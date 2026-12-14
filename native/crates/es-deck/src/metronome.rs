//! A click on every beat of one deck's grid, a different one on each bar's first, each landing on
//! the output frame where the deck plays that beat. Seeks, loops, tempo and the time-stretcher
//! need nothing of their own: the click follows the frames the deck actually played.
//!
//! The control side decodes the clicks and copies the grid; the callback owns the [`Clicker`]
//! that takes them up, places the clicks and plays them.

use std::mem;
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use es_decode::{DecodeError, Streamer};

use crate::clock::DeckClock;
use crate::sync::Grid;
use crate::DeckId;

/// Anything longer is cut, so a wrong file cannot fill memory.
const LONGEST_CLICK_SECONDS: u32 = 1;
/// A deck playing this soon after a beat reached it; any later, a seek or a start jumped past it.
const BEAT_REACHED_WITHIN_SECONDS: f64 = 0.005;
/// A long click can still be ringing when the next beat comes round at a fast tempo.
const VOICES: usize = 4;

/// The playhead after a frame is at least 1, so this marks a frame that played none of the file.
pub(crate) const NOTHING_HEARD: u64 = 0;

/// Interleaved stereo at the device rate.
pub(crate) struct Clicks {
    downbeat: Vec<f32>,
    beat: Vec<f32>,
}

impl Clicks {
    pub fn decode(downbeat: &Path, beat: &Path, sample_rate: u32) -> Result<Self, DecodeError> {
        Ok(Self { downbeat: decode_click(downbeat, sample_rate)?, beat: decode_click(beat, sample_rate)? })
    }

    fn sound(&self, downbeat: bool) -> &[f32] {
        if downbeat {
            &self.downbeat
        } else {
            &self.beat
        }
    }
}

fn decode_click(path: &Path, sample_rate: u32) -> Result<Vec<f32>, DecodeError> {
    let mut streamer = Streamer::open(path, sample_rate)?;
    let mut samples = vec![0.0; (LONGEST_CLICK_SECONDS * sample_rate * 2) as usize];
    let mut filled = 0;
    while filled < samples.len() {
        let frames = streamer.fill(&mut samples[filled..])?;
        if frames == 0 {
            break;
        }
        filled += frames * 2;
    }
    samples.truncate(filled);
    Ok(samples)
}

struct Followed {
    deck: DeckId,
    grid: Grid,
}

/// Passes values to the callback, the newest winning, and takes back the ones it lets go of, so
/// they are dropped here and never in the callback.
struct Handoff<T> {
    exchange: Mutex<Exchange<T>>,
}

struct Exchange<T> {
    incoming: Option<T>,
    outgoing: Option<T>,
}

impl<T> Handoff<T> {
    fn new() -> Self {
        Self { exchange: Mutex::new(Exchange { incoming: None, outgoing: None }) }
    }

    fn send(&self, value: T) {
        let stale = {
            let mut exchange = self.exchange.lock().unwrap_or_else(PoisonError::into_inner);
            (exchange.incoming.replace(value), exchange.outgoing.take())
        };
        drop(stale);
    }

    /// Realtime: never waits. Whatever cannot be taken now is taken by a later call.
    fn receive(&self, current: &mut T) -> bool {
        let Ok(mut exchange) = self.exchange.try_lock() else {
            return false;
        };
        if exchange.outgoing.is_some() {
            return false;
        }
        let Some(newest) = exchange.incoming.take() else {
            return false;
        };
        exchange.outgoing = Some(mem::replace(current, newest));
        true
    }
}

/// What the control side sets and the callback's [`Clicker`] follows.
pub(crate) struct Metronome {
    followed: Mutex<Option<DeckId>>,
    following: Handoff<Option<Box<Followed>>>,
    clicks: Handoff<Option<Box<Clicks>>>,
    linear_gain: AtomicU32,
}

impl Metronome {
    pub fn new() -> Self {
        Self {
            followed: Mutex::new(None),
            following: Handoff::new(),
            clicks: Handoff::new(),
            linear_gain: AtomicU32::new(1.0_f32.to_bits()),
        }
    }

    pub fn follow(&self, deck: Option<DeckId>, grid: Option<&Grid>) {
        *self.followed.lock().unwrap_or_else(PoisonError::into_inner) = deck;
        self.send_following(deck, grid);
    }

    pub fn grid_changed(&self, deck: DeckId, grid: Option<&Grid>) {
        let followed = *self.followed.lock().unwrap_or_else(PoisonError::into_inner);
        if followed == Some(deck) {
            self.send_following(followed, grid);
        }
    }

    fn send_following(&self, deck: Option<DeckId>, grid: Option<&Grid>) {
        let following = deck.zip(grid).map(|(deck, grid)| Box::new(Followed { deck, grid: grid.clone() }));
        self.following.send(following);
    }

    pub fn set_clicks(&self, clicks: Clicks) {
        self.clicks.send(Some(Box::new(clicks)));
    }

    pub fn set_level(&self, linear_gain: f32) {
        self.linear_gain.store(linear_gain.to_bits(), Ordering::Relaxed);
    }

    fn level(&self) -> f32 {
        f32::from_bits(self.linear_gain.load(Ordering::Relaxed))
    }
}

#[derive(Clone, Copy)]
struct Heard {
    beat: i64,
    played: f64,
}

#[derive(Clone, Copy)]
struct Voice {
    downbeat: bool,
    frames_played: usize,
    /// Frame of the current buffer it sounds from: where its beat fell, then 0 for every buffer after.
    starts_at: usize,
}

/// The callback's side of the metronome. Realtime throughout.
pub(crate) struct Clicker {
    metronome: Arc<Metronome>,
    following: Option<Box<Followed>>,
    clicks: Option<Box<Clicks>>,
    last_heard: Option<Heard>,
    voices: [Option<Voice>; VOICES],
    beat_reached_within: f64,
}

impl Clicker {
    pub fn new(metronome: Arc<Metronome>) -> Self {
        Self {
            metronome,
            following: None,
            clicks: None,
            last_heard: None,
            voices: [None; VOICES],
            beat_reached_within: 0.0,
        }
    }

    /// Takes up whatever the control side last set. Call before [`listen`](Self::listen).
    pub fn update(&mut self, sample_rate: u32) {
        if self.metronome.following.receive(&mut self.following) {
            self.last_heard = None;
        }
        self.metronome.clicks.receive(&mut self.clicks);
        self.beat_reached_within = BEAT_REACHED_WITHIN_SECONDS * f64::from(sample_rate);
    }

    pub fn follows(&self, deck: DeckId) -> bool {
        self.following.as_ref().is_some_and(|following| following.deck == deck)
    }

    /// `heard` is the followed deck's playhead after each frame of this buffer. A click starts on
    /// every frame that plays a beat.
    pub fn listen(&mut self, heard: &[u64], clock: &DeckClock) {
        let Some(following) = self.following.as_deref() else {
            return;
        };
        if clock.scrubbing() {
            self.last_heard = None;
            return;
        }
        let grid = &following.grid;
        for (frame, &playhead) in heard.iter().enumerate() {
            if playhead == NOTHING_HEARD {
                self.last_heard = None;
                continue;
            }
            let played = (playhead - 1) as f64;
            let beat = grid.beat_at(played).floor() as i64;
            let now = Heard { beat, played };
            let same_pass_of_beat = self.last_heard.is_some_and(|last| {
                let jumped_back = last.played - played > self.beat_reached_within;
                last.beat == beat && !jumped_back
            });
            self.last_heard = Some(now);
            if same_pass_of_beat {
                continue;
            }
            let reached = played - grid.frame_at(beat as f64) < self.beat_reached_within;
            if reached {
                start_voice(&mut self.voices, frame, grid.is_downbeat(beat));
            }
        }
    }

    /// Adds the clicks still ringing to `out`, interleaved stereo.
    pub fn play_into(&mut self, out: &mut [f32]) {
        let Some(clicks) = self.clicks.as_deref() else {
            self.voices = [None; VOICES];
            return;
        };
        let level = self.metronome.level();
        for slot in &mut self.voices {
            let Some(voice) = slot.as_mut() else {
                continue;
            };
            let sound = clicks.sound(voice.downbeat).get(voice.frames_played * 2..).unwrap_or_default();
            let buffer = out.get_mut(voice.starts_at * 2..).unwrap_or_default();
            let mut frames = 0;
            for (frame, sample) in buffer.chunks_exact_mut(2).zip(sound.chunks_exact(2)) {
                frame[0] += sample[0] * level;
                frame[1] += sample[1] * level;
                frames += 1;
            }
            voice.frames_played += frames;
            voice.starts_at = 0;
            if frames * 2 == sound.len() {
                *slot = None;
            }
        }
    }
}

fn start_voice(voices: &mut [Option<Voice>; VOICES], starts_at: usize, downbeat: bool) {
    let free = voices.iter().position(Option::is_none);
    let oldest = || (0..VOICES).max_by_key(|&i| voices[i].map_or(0, |voice| voice.frames_played)).unwrap_or(0);
    let slot = free.unwrap_or_else(oldest);
    voices[slot] = Some(Voice { downbeat, frames_played: 0, starts_at });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_newest_value_wins_and_the_one_let_go_comes_back_to_the_sender() {
        let handoff = Handoff::new();
        let mut current = 0;
        handoff.send(1);
        handoff.send(2);
        assert!(handoff.receive(&mut current));
        assert_eq!(current, 2);
        assert!(!handoff.receive(&mut current), "nothing new");
        handoff.send(3);
        assert!(handoff.receive(&mut current));
        assert_eq!(current, 3);
    }
}
