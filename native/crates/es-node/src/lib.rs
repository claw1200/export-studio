//! Node bindings for the deck engine and waveform analysis, loaded into Electron's main process.
//!
//! Commands are synchronous and never block: they only send messages and set atomics. Positions
//! are read by polling `snapshot`; load results and errors arrive through the event callback.

use std::path::Path;
use std::sync::Arc;

mod analysis_pool;
pub mod cue_style;
mod library;
mod usb;
mod usb_settings;

use es_deck::{Bands, DeckEvent, DeckSnapshot, Engine, EventSink, OutputDevice};
use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ErrorStrategy, ThreadSafeCallContext, ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi::{Env, JsFunction, JsObject, Task};
use napi_derive::napi;

use crate::analysis_pool::spawn_analysis;

#[napi(object)]
pub struct DeckEventJs {
    /// `loaded` or `error`.
    pub kind: String,
    pub deck: u32,
    pub load_id: f64,
    pub total_frames: f64,
    pub sample_rate: u32,
    pub message: Option<String>,
}

#[napi(object)]
pub struct DeckSnapshotJs {
    pub position_frames: f64,
    pub total_frames: f64,
    pub generation: u32,
    pub sample_rate: u32,
    pub playing: bool,
    pub scrubbing: bool,
    pub loaded: bool,
    pub load_id: f64,
    pub loop_in_frames: f64,
    pub loop_out_frames: f64,
    pub looping: bool,
    pub tempo: f64,
    pub master_tempo: bool,
}

impl From<DeckSnapshot> for DeckSnapshotJs {
    fn from(s: DeckSnapshot) -> Self {
        Self {
            position_frames: s.position_frames as f64,
            total_frames: s.total_frames as f64,
            generation: s.generation,
            sample_rate: s.sample_rate,
            playing: s.playing,
            scrubbing: s.scrubbing,
            loaded: s.loaded,
            load_id: s.load_id as f64,
            loop_in_frames: s.loop_in_frames as f64,
            loop_out_frames: s.loop_out_frames as f64,
            looping: s.looping,
            tempo: s.tempo,
            master_tempo: s.master_tempo,
        }
    }
}

fn event_js(event: DeckEvent) -> DeckEventJs {
    match event {
        DeckEvent::Loaded { deck, load_id, total_frames, sample_rate } => DeckEventJs {
            kind: "loaded".into(),
            deck: deck as u32,
            load_id: load_id as f64,
            total_frames: total_frames as f64,
            sample_rate,
            message: None,
        },
        DeckEvent::Error { deck, load_id, message } => DeckEventJs {
            kind: "error".into(),
            deck: deck as u32,
            load_id: load_id as f64,
            total_frames: 0.0,
            sample_rate: 0,
            message: Some(message),
        },
    }
}

fn engine_error(e: es_deck::EngineError) -> Error {
    Error::new(Status::GenericFailure, e.to_string())
}

/// Each isolator band's level, linear: 0 kills it, 1 leaves it as it is, up to +6 dB.
#[napi(object)]
pub struct EqBandsJs {
    pub low: f64,
    pub mid: f64,
    pub high: f64,
}

impl From<EqBandsJs> for Bands {
    fn from(bands: EqBandsJs) -> Self {
        Bands { low: bands.low as f32, mid: bands.mid as f32, high: bands.high as f32 }
    }
}

#[napi(object)]
pub struct ConnectedOutputJs {
    pub id: String,
    pub name: String,
}

/// The outputs the system offers now.
#[napi]
pub fn connected_outputs() -> Vec<ConnectedOutputJs> {
    es_deck::connected_outputs()
        .into_iter()
        .map(|output| ConnectedOutputJs { id: output.id, name: output.name })
        .collect()
}

fn deck_index(deck: u32) -> usize {
    deck as usize
}

#[napi]
pub struct AudioEngine {
    engine: Option<Engine>,
}

#[napi]
impl AudioEngine {
    /// Opens the output with `device_id` (paused), or the system default for null or when it is not
    /// connected, and starts `decks` decode threads.
    #[napi(constructor)]
    pub fn new(
        env: Env,
        decks: u32,
        device_id: Option<String>,
        #[napi(ts_arg_type = "(event: DeckEventJs) => void")] on_event: JsFunction,
    ) -> Result<Self> {
        let mut tsfn: ThreadsafeFunction<DeckEventJs, ErrorStrategy::Fatal> =
            on_event.create_threadsafe_function(0, |ctx: ThreadSafeCallContext<DeckEventJs>| Ok(vec![ctx.value]))?;
        // Events must not keep the process alive on their own.
        tsfn.unref(&env)?;
        let events: EventSink = Arc::new(move |event| {
            tsfn.call(event_js(event), ThreadsafeFunctionCallMode::NonBlocking);
        });
        let engine =
            Engine::new(decks.max(1) as usize, &events, OutputDevice::from(device_id)).map_err(engine_error)?;
        Ok(Self { engine: Some(engine) })
    }

    /// Moves playback to the output with `device_id`, or the system default for null, keeping every
    /// deck as it was.
    #[napi]
    pub fn switch_output(&self, device_id: Option<String>) -> Result<()> {
        let Some(engine) = self.engine() else {
            return Ok(());
        };
        engine.switch_output(OutputDevice::from(device_id)).map_err(engine_error)
    }

    /// Stops playback and drops the device and decode threads. Further commands do nothing.
    #[napi]
    pub fn close(&mut self) {
        self.engine.take();
    }

    fn engine(&self) -> Option<&Engine> {
        self.engine.as_ref()
    }

    #[napi(getter)]
    pub fn sample_rate(&self) -> u32 {
        self.engine().map(|e| e.sample_rate()).unwrap_or(0)
    }

    #[napi]
    pub fn load(&self, deck: u32, path: String, request: f64) {
        let Some(engine) = self.engine() else {
            return;
        };
        engine.load(deck_index(deck), Path::new(&path), request.max(1.0) as u64);
    }

    #[napi]
    pub fn unload(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.unload(deck_index(deck));
        }
    }

    #[napi]
    pub fn play(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.play(deck_index(deck));
        }
    }

    /// Starts the deck where it is, synced or not: what holding CUE does.
    #[napi]
    pub fn play_unsynced(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.play_unsynced(deck_index(deck));
        }
    }

    /// Lines a playing deck up with its synced partner, if that is playing too.
    #[napi]
    pub fn align(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.align(deck_index(deck));
        }
    }

    /// The deck's beats in ms into the file, each with the tempo from it on and its place in the
    /// bar from 1. Empty clears it.
    #[napi]
    pub fn set_beatgrid(&self, deck: u32, times_ms: Vec<f64>, bpms: Vec<f64>, places_in_bar: Vec<u32>) {
        if let Some(engine) = self.engine() {
            let places: Vec<u8> = places_in_bar.into_iter().map(|place| place.min(u32::from(u8::MAX)) as u8).collect();
            engine.set_beatgrid(deck_index(deck), &times_ms, &bpms, &places);
        }
    }

    /// Clicks on `deck`'s beats as it plays them; null stops it.
    #[napi]
    pub fn set_metronome(&self, deck: Option<u32>) {
        if let Some(engine) = self.engine() {
            engine.set_metronome(deck.map(deck_index));
        }
    }

    /// Throws when either file cannot be read, keeping the sounds it had.
    #[napi]
    pub fn set_metronome_sounds(&self, downbeat_path: String, beat_path: String) -> Result<()> {
        let Some(engine) = self.engine() else {
            return Ok(());
        };
        engine.set_metronome_sounds(Path::new(&downbeat_path), Path::new(&beat_path)).map_err(engine_error)
    }

    #[napi]
    pub fn set_metronome_level(&self, gain: f64) {
        if let Some(engine) = self.engine() {
            engine.set_metronome_level(gain as f32);
        }
    }

    /// `follower` keeps `master`'s tempo and starts on its beat.
    #[napi]
    pub fn set_sync(&self, master: u32, follower: u32) {
        if let Some(engine) = self.engine() {
            engine.set_sync(Some((deck_index(master), deck_index(follower))));
        }
    }

    #[napi]
    pub fn clear_sync(&self) {
        if let Some(engine) = self.engine() {
            engine.set_sync(None);
        }
    }

    #[napi]
    pub fn pause(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.pause(deck_index(deck));
        }
    }

    #[napi]
    pub fn seek(&self, deck: u32, ms: f64) {
        if let Some(engine) = self.engine() {
            engine.seek(deck_index(deck), ms);
        }
    }

    #[napi]
    pub fn stop_at(&self, deck: u32, ms: f64) {
        if let Some(engine) = self.engine() {
            engine.stop_at(deck_index(deck), ms);
        }
    }

    #[napi]
    pub fn scrub_begin(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.scrub_begin(deck_index(deck));
        }
    }

    /// `at` is the pointer event's timestamp in ms, from which the scrub's speed is measured.
    #[napi]
    pub fn scrub_to(&self, deck: u32, ms: f64, at: f64) {
        if let Some(engine) = self.engine() {
            engine.scrub_to(deck_index(deck), ms, at);
        }
    }

    #[napi]
    pub fn scrub_end(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.scrub_end(deck_index(deck));
        }
    }

    #[napi]
    pub fn set_loop(&self, deck: u32, in_ms: f64, out_ms: f64, enter: bool) {
        if let Some(engine) = self.engine() {
            engine.set_loop(deck_index(deck), in_ms, out_ms, enter);
        }
    }

    #[napi]
    pub fn set_looping(&self, deck: u32, on: bool) {
        if let Some(engine) = self.engine() {
            engine.set_looping(deck_index(deck), on);
        }
    }

    #[napi]
    pub fn clear_loop(&self, deck: u32) {
        if let Some(engine) = self.engine() {
            engine.clear_loop(deck_index(deck));
        }
    }

    /// Playback speed as a multiple of the file's.
    #[napi]
    pub fn set_tempo(&self, deck: u32, tempo: f64) {
        if let Some(engine) = self.engine() {
            engine.set_tempo(deck_index(deck), tempo);
        }
    }

    #[napi]
    pub fn set_master_tempo(&self, deck: u32, on: bool) {
        if let Some(engine) = self.engine() {
            engine.set_master_tempo(deck_index(deck), on);
        }
    }

    #[napi]
    pub fn play_together(&self, decks: Vec<u32>) {
        if let Some(engine) = self.engine() {
            let decks: Vec<_> = decks.into_iter().map(deck_index).collect();
            engine.play_together(&decks);
        }
    }

    #[napi]
    pub fn nudge(&self, deck: u32, delta_ms: f64) {
        if let Some(engine) = self.engine() {
            engine.nudge(deck_index(deck), delta_ms);
        }
    }

    #[napi]
    pub fn set_key_shift(&self, deck: u32, semitones: i32) {
        if let Some(engine) = self.engine() {
            engine.set_key_shift(deck_index(deck), semitones);
        }
    }

    #[napi]
    pub fn set_deck_gain(&self, deck: u32, gain: f64) {
        if let Some(engine) = self.engine() {
            engine.set_deck_gain(deck_index(deck), gain as f32);
        }
    }

    /// The deck's isolator bands; null takes the isolator out of its path.
    #[napi]
    pub fn set_deck_eq(&self, deck: u32, bands: Option<EqBandsJs>) {
        if let Some(engine) = self.engine() {
            engine.set_deck_eq(deck_index(deck), bands.map(Bands::from));
        }
    }

    #[napi]
    pub fn normalise_to(&self, peak_db: f64) {
        if let Some(engine) = self.engine() {
            engine.normalise_to(peak_db as f32);
        }
    }

    #[napi]
    pub fn stop_normalising(&self) {
        if let Some(engine) = self.engine() {
            engine.stop_normalising();
        }
    }

    #[napi]
    pub fn set_volume(&self, gain: f64) {
        if let Some(engine) = self.engine() {
            engine.set_volume(gain as f32);
        }
    }

    #[napi]
    pub fn snapshot(&self, deck: u32) -> Option<DeckSnapshotJs> {
        self.engine().and_then(|e| e.snapshot(deck_index(deck))).map(Into::into)
    }

    #[napi]
    pub fn any_sounding(&self) -> bool {
        self.engine().is_some_and(|e| e.any_sounding())
    }

    /// Lets the device go idle once nothing is sounding.
    #[napi]
    pub fn settle(&self) {
        if let Some(engine) = self.engine() {
            engine.settle();
        }
    }
}

#[napi(object)]
pub struct WaveJs {
    /// Envelope entries per second.
    pub rate: f64,
    pub data: Int16Array,
    pub peak: i32,
    pub bands: Option<Uint8Array>,
    pub band_rate: Option<f64>,
}

pub struct Analyse {
    path: String,
    bands: bool,
    /// 1–100. 100 is the full scan; lower values thin the waveform so a preview finishes quickly.
    quality: u32,
}

impl Task for Analyse {
    type Output = Option<es_wave::Wave>;
    type JsValue = Option<WaveJs>;

    fn compute(&mut self) -> Result<Self::Output> {
        es_wave::analyse(Path::new(&self.path), self.bands, self.quality)
            .map_err(|e| Error::new(Status::GenericFailure, e.to_string()))
    }

    fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
        Ok(output.map(|wave| WaveJs {
            rate: wave.rate,
            data: Int16Array::new(wave.data),
            peak: wave.peak,
            band_rate: wave.bands.is_some().then_some(wave.band_rate),
            bands: wave.bands.map(Uint8Array::new),
        }))
    }
}

/// Decodes and analyses a file off the main thread. Null when it is too short to draw.
#[napi(ts_return_type = "Promise<WaveJs | null>")]
pub fn analyse(env: Env, path: String, bands: bool, quality: u32) -> Result<JsObject> {
    spawn_analysis(env, Analyse { path, bands, quality })
}

#[napi(object)]
pub struct GridJs {
    pub times: Vec<u32>,
    pub beats: Vec<u32>,
    pub bpms: Vec<f64>,
}

impl GridJs {
    fn beats(&self) -> Vec<es_analyse::Beat> {
        self.times
            .iter()
            .zip(&self.beats)
            .zip(&self.bpms)
            .map(|((&time_ms, &number), &bpm)| es_analyse::Beat {
                number: u8::try_from(number).unwrap_or(0),
                tempo_x100: (bpm * 100.0).round().clamp(0.0, f64::from(u16::MAX)) as u16,
                time_ms,
            })
            .collect()
    }
}

#[napi(object)]
pub struct TrackAnalysisOptionsJs {
    pub grid: bool,
    pub key: bool,
    pub sections: bool,
    pub dynamic: bool,
    pub min_bpm: f64,
    pub max_bpm: f64,
    pub high_precision: bool,
    pub round_bpm: bool,
    pub kept_grid: Option<GridJs>,
}

#[napi(object)]
pub struct SectionJs {
    /// Index into the grid the sections were found on.
    pub first_beat: u32,
    pub kind: String,
}

#[napi(object)]
pub struct KeyJs {
    /// 0 is C.
    pub tonic: u32,
    pub minor: bool,
}

#[napi(object)]
pub struct TrackAnalysisJs {
    pub duration: f64,
    /// 0 when no grid was found or asked for.
    pub bpm: f64,
    /// Per beat: its number in the bar (1 to 4), tempo × 100, and time in ms.
    pub beat_numbers: Uint8Array,
    pub beat_tempos: Uint16Array,
    pub beat_times: Uint32Array,
    pub key: Option<KeyJs>,
    /// Eight bytes per 1/150 s: peak and RMS of the whole signal, then the low, mid and high bands.
    pub waveform: Uint8Array,
    pub sections: Vec<SectionJs>,
}

pub struct AnalyseTrack {
    path: String,
    options: es_analyse::Options,
}

impl Task for AnalyseTrack {
    type Output = es_analyse::Analysis;
    type JsValue = TrackAnalysisJs;

    fn compute(&mut self) -> Result<Self::Output> {
        es_analyse::analyse_file(Path::new(&self.path), &self.options)
            .map_err(|e| Error::new(Status::GenericFailure, e.to_string()))
    }

    fn resolve(&mut self, _env: Env, a: Self::Output) -> Result<Self::JsValue> {
        Ok(TrackAnalysisJs {
            duration: a.duration,
            bpm: a.bpm,
            beat_numbers: Uint8Array::new(a.beats.iter().map(|b| b.number).collect()),
            beat_tempos: Uint16Array::new(a.beats.iter().map(|b| b.tempo_x100).collect()),
            beat_times: Uint32Array::new(a.beats.iter().map(|b| b.time_ms).collect()),
            key: a.key.map(|k| KeyJs { tonic: k.tonic as u32, minor: k.minor }),
            waveform: Uint8Array::new(a.waveform),
            sections: a
                .sections
                .iter()
                .map(|section| SectionJs {
                    first_beat: u32::try_from(section.first_beat).unwrap_or(u32::MAX),
                    kind: section.kind.name().to_owned(),
                })
                .collect(),
        })
    }
}

/// Beatgrid, tempo, key, sections and waveform loudness for a file, worked out off the main thread.
#[napi(ts_return_type = "Promise<TrackAnalysisJs>")]
pub fn analyse_track(env: Env, path: String, options: TrackAnalysisOptionsJs) -> Result<JsObject> {
    spawn_analysis(
        env,
        AnalyseTrack {
            path,
            options: es_analyse::Options {
                grid: options.grid,
                key: options.key,
                sections: options.sections,
                kept_grid: options.kept_grid.as_ref().map(GridJs::beats),
                tempo: es_analyse::TempoOptions {
                    min_bpm: options.min_bpm,
                    max_bpm: options.max_bpm.max(options.min_bpm + 1.0),
                    dynamic: options.dynamic,
                    high_precision: options.high_precision,
                    round_bpm: options.round_bpm,
                },
            },
        },
    )
}
