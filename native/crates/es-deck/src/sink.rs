//! Where the mixed audio goes: an output device, or a test harness.

use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};

use crate::{EngineError, Result};

/// The render callback: fills interleaved stereo at the sink's rate. Realtime.
pub type Render = Box<dyn FnMut(&mut [f32]) + Send>;

pub trait Sink: Send + Sync {
    fn sample_rate(&self) -> u32;
    /// Asks for the device to run. Cheap when it already is.
    fn start(&self);
    /// Lets the device go idle. The sink keeps running briefly first so a fade-out is heard.
    fn stop(&self);
    /// Moves playback to another output at the same rate, or leaves it where it was on failure.
    fn switch_device(&self, device: OutputDevice) -> Result<()>;
}

/// Frames rendered per pass when converting to the device's layout.
const CHUNK_FRAMES: usize = 1024;

/// How long the device keeps running after the last sound, so stop fades reach the speakers.
const IDLE_GRACE: Duration = Duration::from_millis(150);

/// Which output the sink plays through. `Chosen` holds a [`ConnectedOutput::id`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OutputDevice {
    SystemDefault,
    Chosen(String),
}

impl From<Option<String>> for OutputDevice {
    fn from(id: Option<String>) -> Self {
        id.map_or(Self::SystemDefault, Self::Chosen)
    }
}

/// An output the system offers now. The id stays the same across launches and renames.
#[derive(Debug, Clone)]
pub struct ConnectedOutput {
    pub id: String,
    pub name: String,
}

pub fn connected_outputs() -> Vec<ConnectedOutput> {
    let Ok(devices) = cpal::default_host().output_devices() else {
        return Vec::new();
    };
    devices
        .filter_map(|device| {
            let id = device.id().ok()?.to_string();
            let name = device.description().ok()?.name().to_owned();
            Some(ConnectedOutput { id, name })
        })
        .collect()
}

/// Shared between the streams the sink builds, so a new device takes over the same mix. Only the
/// callback of the stream playing at the time locks it, and it only ever tries.
type SharedRender = Arc<Mutex<Render>>;

enum SinkCommand {
    Start,
    Stop,
    Switch(OutputDevice, Sender<Result<()>>),
    Quit,
}

/// An output device, driven from a thread that owns the stream so it can idle once the sound stops.
pub struct CpalSink {
    sample_rate: u32,
    commands: Mutex<Sender<SinkCommand>>,
    thread: Option<thread::JoinHandle<()>>,
}

impl CpalSink {
    /// Opens `device` at its own rate, or the system default when it is not connected.
    pub fn open(render: Render, device: OutputDevice) -> Result<Self> {
        let render: SharedRender = Arc::new(Mutex::new(render));
        let (ready_tx, ready_rx) = mpsc::channel::<Result<u32>>();
        let (tx, rx) = mpsc::channel::<SinkCommand>();
        let thread = thread::Builder::new().name("es-audio-device".into()).spawn(move || {
            let (mut stream, sample_rate) = match open_stream(&render, &device) {
                Ok(opened) => opened,
                Err(e) => {
                    let _ = ready_tx.send(Err(e));
                    return;
                }
            };
            let _ = ready_tx.send(Ok(sample_rate));
            let mut running = false;
            let mut stop_pending = false;
            loop {
                let command = if stop_pending {
                    match rx.recv_timeout(IDLE_GRACE) {
                        Ok(c) => Some(c),
                        Err(RecvTimeoutError::Timeout) => None,
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                } else {
                    match rx.recv() {
                        Ok(c) => Some(c),
                        Err(_) => break,
                    }
                };
                match command {
                    Some(SinkCommand::Start) => {
                        stop_pending = false;
                        if !running {
                            running = stream.play().is_ok();
                        }
                    }
                    Some(SinkCommand::Stop) => stop_pending = running,
                    Some(SinkCommand::Switch(device, reply)) => {
                        let switched = switch_stream(&render, &device, sample_rate).map(|next| {
                            stream = next;
                            if running {
                                running = stream.play().is_ok();
                            }
                        });
                        let _ = reply.send(switched);
                    }
                    Some(SinkCommand::Quit) => break,
                    None => {
                        stop_pending = false;
                        if running {
                            let _ = stream.pause();
                            running = false;
                        }
                    }
                }
            }
        })?;
        let sample_rate = ready_rx.recv().map_err(|_| thread_gone())??;
        Ok(Self { sample_rate, commands: Mutex::new(tx), thread: Some(thread) })
    }

    fn send(&self, command: SinkCommand) {
        let tx = self.commands.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = tx.send(command);
    }
}

fn thread_gone() -> EngineError {
    EngineError::Device("the audio thread did not start".into())
}

impl Drop for CpalSink {
    fn drop(&mut self) {
        self.send(SinkCommand::Quit);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Sink for CpalSink {
    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    fn start(&self) {
        self.send(SinkCommand::Start);
    }

    fn stop(&self) {
        self.send(SinkCommand::Stop);
    }

    fn switch_device(&self, device: OutputDevice) -> Result<()> {
        let (reply_tx, reply_rx) = mpsc::channel();
        self.send(SinkCommand::Switch(device, reply_tx));
        reply_rx.recv().map_err(|_| thread_gone())?
    }
}

fn find_device(host: &cpal::Host, device: &OutputDevice) -> Option<cpal::Device> {
    match device {
        OutputDevice::SystemDefault => host.default_output_device(),
        OutputDevice::Chosen(id) => host.device_by_id(&id.parse().ok()?),
    }
}

fn device_error(e: impl std::fmt::Display) -> EngineError {
    EngineError::Device(e.to_string())
}

fn open_stream(render: &SharedRender, device: &OutputDevice) -> Result<(cpal::Stream, u32)> {
    let host = cpal::default_host();
    let device = find_device(&host, device).or_else(|| host.default_output_device()).ok_or(EngineError::NoDevice)?;
    let config = device.default_output_config().map_err(device_error)?;
    let rate = config.sample_rate();
    Ok((build_stream(render, &device, config)?, rate))
}

/// The rest of the engine is timed at `sample_rate`, so the new device has to run at it too.
fn switch_stream(render: &SharedRender, device: &OutputDevice, sample_rate: u32) -> Result<cpal::Stream> {
    let host = cpal::default_host();
    let device = find_device(&host, device).ok_or(EngineError::NotConnected)?;
    build_stream(render, &device, config_at_rate(&device, sample_rate)?)
}

fn config_at_rate(device: &cpal::Device, sample_rate: u32) -> Result<cpal::SupportedStreamConfig> {
    let preferred = device.default_output_config().map_err(device_error)?;
    if preferred.sample_rate() == sample_rate {
        return Ok(preferred);
    }
    device
        .supported_output_configs()
        .map_err(device_error)?
        .filter(|range| playable(range.sample_format()))
        .filter_map(|range| range.try_with_sample_rate(sample_rate))
        .max_by_key(|config| {
            (config.sample_format() == preferred.sample_format(), config.channels() == preferred.channels())
        })
        .ok_or(EngineError::RateUnsupported(sample_rate))
}

fn playable(format: SampleFormat) -> bool {
    matches!(format, SampleFormat::F32 | SampleFormat::I16 | SampleFormat::U16 | SampleFormat::I32)
}

fn build_stream(
    render: &SharedRender,
    device: &cpal::Device,
    supported: cpal::SupportedStreamConfig,
) -> Result<cpal::Stream> {
    let format = supported.sample_format();
    let config: cpal::StreamConfig = supported.into();
    let render = Arc::clone(render);
    let stream = match format {
        SampleFormat::F32 => output::<f32>(device, config, render),
        SampleFormat::I16 => output::<i16>(device, config, render),
        SampleFormat::U16 => output::<u16>(device, config, render),
        SampleFormat::I32 => output::<i32>(device, config, render),
        other => Err(EngineError::Device(format!("unsupported sample format {other}"))),
    }?;
    // Nothing plays until a deck asks for it.
    let _ = stream.pause();
    Ok(stream)
}

fn output<T>(device: &cpal::Device, config: cpal::StreamConfig, render: SharedRender) -> Result<cpal::Stream>
where
    T: SizedSample + FromSample<f32>,
{
    let channels = usize::from(config.channels.max(1));
    let mut stereo = vec![0.0_f32; CHUNK_FRAMES * 2];
    device
        .build_output_stream(
            config,
            move |data: &mut [T], _| {
                let mut render = render.try_lock();
                for chunk in data.chunks_mut(CHUNK_FRAMES * channels) {
                    let frames = chunk.len() / channels;
                    let buffer = &mut stereo[..frames * 2];
                    buffer.fill(0.0);
                    if let Ok(render) = render.as_mut() {
                        render(buffer);
                    }
                    for (frame, pair) in chunk.chunks_exact_mut(channels).zip(buffer.chunks_exact(2)) {
                        if channels == 1 {
                            frame[0] = T::from_sample((pair[0] + pair[1]) * 0.5);
                            continue;
                        }
                        frame[0] = T::from_sample(pair[0]);
                        frame[1] = T::from_sample(pair[1]);
                        for rest in &mut frame[2..] {
                            *rest = T::from_sample(0.0);
                        }
                    }
                }
            },
            |e| eprintln!("[es-deck] audio device error: {e}"),
            None,
        )
        .map_err(device_error)
}

/// A sink with no device: tests pull audio from it by hand.
pub struct NullSink {
    sample_rate: u32,
    render: Mutex<Render>,
    running: Arc<std::sync::atomic::AtomicBool>,
}

impl NullSink {
    pub fn new(render: Render, sample_rate: u32) -> Self {
        Self { sample_rate, render: Mutex::new(render), running: Arc::default() }
    }

    /// Renders `frames` frames of interleaved stereo, as the device callback would.
    pub fn pull(&self, frames: usize) -> Vec<f32> {
        let mut out = vec![0.0; frames * 2];
        self.pull_into(&mut out);
        out
    }

    pub fn pull_into(&self, out: &mut [f32]) {
        out.fill(0.0);
        let mut render = self.render.lock().unwrap_or_else(PoisonError::into_inner);
        (render)(out);
    }

    pub fn running(&self) -> bool {
        self.running.load(std::sync::atomic::Ordering::Relaxed)
    }
}

impl Sink for NullSink {
    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    fn start(&self) {
        self.running.store(true, std::sync::atomic::Ordering::Relaxed);
    }

    fn stop(&self) {
        self.running.store(false, std::sync::atomic::Ordering::Relaxed);
    }

    fn switch_device(&self, _device: OutputDevice) -> Result<()> {
        Err(EngineError::NoDevice)
    }
}
