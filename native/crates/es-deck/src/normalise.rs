//! Peak normalisation: each deck's track is scaled so its loudest sample lands on one target level.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use es_decode::Streamer;

pub type Decibels = f32;

const FULL_SCALE: f32 = 1.0;
const OFF: f32 = -1.0;
/// About -60 dBFS. Lifting a track this quiet to the target would only lift its noise.
const SILENCE: f32 = 0.001;
const REMEMBERED_PEAKS: usize = 256;
const SCAN_FRAMES: usize = 4096;

fn linear(level: Decibels) -> f32 {
    10f32.powf(level / 20.0)
}

#[derive(Default)]
struct DeckTrack {
    /// Bumped on every load and unload, so a scan of a track the deck has moved on from is dropped.
    ticket: u64,
    path: Option<PathBuf>,
}

pub struct Normaliser {
    target_peak: AtomicU32,
    track_peaks: Vec<AtomicU32>,
    tracks: Mutex<Vec<DeckTrack>>,
    remembered: Mutex<HashMap<PathBuf, f32>>,
}

impl Normaliser {
    pub fn new(decks: usize) -> Self {
        Self {
            target_peak: AtomicU32::new(OFF.to_bits()),
            track_peaks: (0..decks).map(|_| AtomicU32::new(FULL_SCALE.to_bits())).collect(),
            tracks: Mutex::new((0..decks).map(|_| DeckTrack::default()).collect()),
            remembered: Mutex::default(),
        }
    }

    /// Read by the audio callback, so it only loads atomics.
    pub fn gain(&self, deck: usize) -> f32 {
        let target = f32::from_bits(self.target_peak.load(Ordering::Relaxed));
        if target < 0.0 {
            return 1.0;
        }
        let peak = self.track_peaks.get(deck).map_or(FULL_SCALE, |p| f32::from_bits(p.load(Ordering::Relaxed)));
        target / peak
    }

    fn is_on(&self) -> bool {
        f32::from_bits(self.target_peak.load(Ordering::Relaxed)) >= 0.0
    }

    pub fn normalise_to(self: &Arc<Self>, peak: Decibels) {
        let was_on = self.is_on();
        self.target_peak.store(linear(peak.min(0.0)).to_bits(), Ordering::Relaxed);
        if was_on {
            return;
        }
        let loaded: Vec<(usize, u64, PathBuf)> = lock(&self.tracks)
            .iter()
            .enumerate()
            .filter_map(|(deck, track)| Some((deck, track.ticket, track.path.clone()?)))
            .collect();
        for (deck, ticket, path) in loaded {
            self.find_peak(deck, ticket, path);
        }
    }

    pub fn stop_normalising(&self) {
        self.target_peak.store(OFF.to_bits(), Ordering::Relaxed);
    }

    pub fn track_loaded(self: &Arc<Self>, deck: usize, path: &Path) {
        let Some(ticket) = self.replace_track(deck, Some(path.to_path_buf())) else {
            return;
        };
        if self.is_on() {
            self.find_peak(deck, ticket, path.to_path_buf());
        }
    }

    pub fn track_unloaded(&self, deck: usize) {
        self.replace_track(deck, None);
    }

    /// Until its peak is known a track is taken to reach full scale, as most released music does.
    fn replace_track(&self, deck: usize, path: Option<PathBuf>) -> Option<u64> {
        let mut tracks = lock(&self.tracks);
        let track = tracks.get_mut(deck)?;
        track.ticket += 1;
        track.path = path;
        self.track_peaks[deck].store(FULL_SCALE.to_bits(), Ordering::Relaxed);
        Some(track.ticket)
    }

    fn find_peak(self: &Arc<Self>, deck: usize, ticket: u64, path: PathBuf) {
        if let Some(&peak) = lock(&self.remembered).get(&path) {
            self.land_peak(deck, ticket, peak);
            return;
        }
        let this = Arc::clone(self);
        let scan = move || {
            let Some(peak) = scan_peak(&path, || this.is_current(deck, ticket)) else {
                return;
            };
            this.remember(path, peak);
            this.land_peak(deck, ticket, peak);
        };
        if let Err(e) = std::thread::Builder::new().name("es-deck-peak".into()).spawn(scan) {
            eprintln!("[es-deck] could not start a peak scan: {e}");
        }
    }

    fn is_current(&self, deck: usize, ticket: u64) -> bool {
        lock(&self.tracks).get(deck).is_some_and(|track| track.ticket == ticket)
    }

    fn land_peak(&self, deck: usize, ticket: u64, peak: f32) {
        let tracks = lock(&self.tracks);
        if tracks.get(deck).is_some_and(|track| track.ticket == ticket) {
            let audible = if peak > SILENCE { peak } else { FULL_SCALE };
            self.track_peaks[deck].store(audible.to_bits(), Ordering::Relaxed);
        }
    }

    fn remember(&self, path: PathBuf, peak: f32) {
        let mut remembered = lock(&self.remembered);
        if remembered.len() >= REMEMBERED_PEAKS {
            remembered.clear();
        }
        remembered.insert(path, peak);
    }
}

/// The largest sample on either channel. None when the file can't be read or `wanted` turns false.
fn scan_peak(path: &Path, wanted: impl Fn() -> bool) -> Option<f32> {
    let mut streamer = Streamer::open(path, 0).ok()?;
    let mut buffer = vec![0.0f32; SCAN_FRAMES * 2];
    let mut peak = 0.0f32;
    while wanted() {
        let frames = streamer.fill(&mut buffer).ok()?;
        if frames == 0 {
            return Some(peak);
        }
        peak = buffer[..frames * 2].iter().fold(peak, |p, s| p.max(s.abs()));
    }
    None
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}
