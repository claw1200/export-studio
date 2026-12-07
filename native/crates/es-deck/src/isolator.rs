//! A three-band isolator: a deck's low, mid and high turned up or down on their own, down to
//! nothing, the way a DJ mixer's isolator-mode EQ does. Each knob is a level on a band, not a
//! filter sweep: the crossovers never move, only how much of each band comes through.
//!
//! The signal splits at [`LOW_MID_HZ`] and then the rest at [`MID_HIGH_HZ`], each through a
//! 4th-order Linkwitz-Riley crossover, two cascaded Butterworth sections (Q = 1/√2) each side. The
//! two halves of a Linkwitz-Riley split are in phase and sum to an allpass, so the low band also
//! goes through the allpass the upper split puts on the mid and high. All three then line up and
//! sum flat: with every band at unity the output has the input's magnitude at every frequency,
//! and a killed band falls away at 24 dB/octave.
//!
//! Splitting and summing still shifts phase around the crossovers, so a deck that is not using the
//! isolator bypasses it and hears its input exactly. Going in or out of the path crossfades over a
//! few milliseconds rather than switching, so neither change clicks.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};

use crate::smooth::Smoothed;

/// Where the low band ends. Pioneer does not publish its isolator crossovers: the 70 Hz in DJM
/// spec sheets is the EQ mode's band centre. Measurements and DJs' reports put the isolator's LOW
/// knob acting up to about 200–300 Hz, and Denon's X1800/X1850 isolator crosses at 220 Hz. At
/// 200 Hz a Linkwitz-Riley 4th-order low cut is already 1.6 dB down at 300 Hz and 24 dB down by 100
/// Hz, which matches how a DJM kill sounds: the kick and sub go, the bass guitar's body thins.
pub const LOW_MID_HZ: f64 = 200.0;

/// Where the high band starts. DJ isolators cross over somewhere around 2–4 kHz; at 2.5 kHz a HI
/// kill takes the hats, cymbals and air while the vocal's body stays with the mid.
pub const MID_HIGH_HZ: f64 = 2_500.0;

/// The most a band can be turned up: +6 dB, the boost a DJM's isolator knobs give.
pub const MAX_BAND_GAIN: f32 = 2.0;

/// Q of each Butterworth section; two in series make a Linkwitz-Riley 4th order.
const BUTTERWORTH_Q: f64 = std::f64::consts::FRAC_1_SQRT_2;

/// Time constant, in milliseconds, for the band levels and for going in and out of the path.
const GLIDE_MS: f32 = 10.0;

/// Each band's level, linear: 0 kills it, 1 leaves it as it is, up to [`MAX_BAND_GAIN`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bands {
    pub low: f32,
    pub mid: f32,
    pub high: f32,
}

impl Bands {
    pub const UNITY: Bands = Bands { low: 1.0, mid: 1.0, high: 1.0 };

    /// Each level within range; anything not a number leaves its band as it is.
    fn clamped(self) -> Self {
        let clamp = |gain: f32| if gain.is_finite() { gain.clamp(0.0, MAX_BAND_GAIN) } else { 1.0 };
        Self { low: clamp(self.low), mid: clamp(self.mid), high: clamp(self.high) }
    }
}

/// A deck's isolator setting as the control side last left it, for the audio callback to read
/// without locking. A read between two band writes can mix old and new levels; the glide hides it.
pub struct IsolatorSetting {
    low: AtomicU32,
    mid: AtomicU32,
    high: AtomicU32,
    engaged: AtomicBool,
}

impl IsolatorSetting {
    pub fn bypassed() -> Self {
        let unity = 1.0_f32.to_bits();
        Self {
            low: AtomicU32::new(unity),
            mid: AtomicU32::new(unity),
            high: AtomicU32::new(unity),
            engaged: AtomicBool::new(false),
        }
    }

    /// `None` takes the isolator out of the deck's path.
    pub fn set(&self, bands: Option<Bands>) {
        if let Some(bands) = bands.map(Bands::clamped) {
            self.low.store(bands.low.to_bits(), Ordering::Relaxed);
            self.mid.store(bands.mid.to_bits(), Ordering::Relaxed);
            self.high.store(bands.high.to_bits(), Ordering::Relaxed);
        }
        self.engaged.store(bands.is_some(), Ordering::Relaxed);
    }

    pub fn get(&self) -> Option<Bands> {
        self.engaged.load(Ordering::Relaxed).then(|| Bands {
            low: f32::from_bits(self.low.load(Ordering::Relaxed)),
            mid: f32::from_bits(self.mid.load(Ordering::Relaxed)),
            high: f32::from_bits(self.high.load(Ordering::Relaxed)),
        })
    }
}

/// One second-order section, transposed direct form II, in f64: at 200 Hz and audio sample rates
/// the poles sit close to the unit circle, where f32 state drifts and hisses. Coefficients are the
/// RBJ cookbook's, which all share one bilinear mapping, so they combine as their analogue
/// prototypes do.
#[derive(Clone, Copy)]
struct Biquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    z1: f64,
    z2: f64,
}

/// The cookbook's shared terms at `hz`: cos ω₀ and α.
fn cookbook_terms(hz: f64, sample_rate: f64) -> (f64, f64) {
    let w0 = 2.0 * std::f64::consts::PI * hz / sample_rate;
    let (sin, cos) = w0.sin_cos();
    (cos, sin / (2.0 * BUTTERWORTH_Q))
}

impl Biquad {
    fn normalised(b: [f64; 3], a: [f64; 3]) -> Self {
        let [a0, a1, a2] = a;
        Self { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: a1 / a0, a2: a2 / a0, z1: 0.0, z2: 0.0 }
    }

    fn low_pass(hz: f64, sample_rate: f64) -> Self {
        let (cos, alpha) = cookbook_terms(hz, sample_rate);
        let b = (1.0 - cos) / 2.0;
        Self::normalised([b, 1.0 - cos, b], [1.0 + alpha, -2.0 * cos, 1.0 - alpha])
    }

    fn high_pass(hz: f64, sample_rate: f64) -> Self {
        let (cos, alpha) = cookbook_terms(hz, sample_rate);
        let b = (1.0 + cos) / 2.0;
        Self::normalised([b, -(1.0 + cos), b], [1.0 + alpha, -2.0 * cos, 1.0 - alpha])
    }

    /// The allpass a Linkwitz-Riley 4th-order split at `hz` sums to.
    fn all_pass(hz: f64, sample_rate: f64) -> Self {
        let (cos, alpha) = cookbook_terms(hz, sample_rate);
        Self::normalised([1.0 - alpha, -2.0 * cos, 1.0 + alpha], [1.0 + alpha, -2.0 * cos, 1.0 - alpha])
    }

    fn step(&mut self, x: f64) -> f64 {
        let y = self.b0 * x + self.z1;
        self.z1 = self.b1 * x - self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }
}

/// A Linkwitz-Riley 4th-order split: two sections low-pass, two high-pass.
#[derive(Clone, Copy)]
struct Crossover {
    low: [Biquad; 2],
    high: [Biquad; 2],
}

impl Crossover {
    fn new(hz: f64, sample_rate: f64) -> Self {
        Self { low: [Biquad::low_pass(hz, sample_rate); 2], high: [Biquad::high_pass(hz, sample_rate); 2] }
    }

    fn split(&mut self, x: f64) -> (f64, f64) {
        let [low_a, low_b] = &mut self.low;
        let [high_a, high_b] = &mut self.high;
        (low_b.step(low_a.step(x)), high_b.step(high_a.step(x)))
    }
}

/// One channel split into low, mid and high, in phase with each other.
#[derive(Clone, Copy)]
struct ThreeWay {
    low_mid: Crossover,
    mid_high: Crossover,
    low_phase: Biquad,
}

impl ThreeWay {
    fn new(sample_rate: f64) -> Self {
        Self {
            low_mid: Crossover::new(LOW_MID_HZ, sample_rate),
            mid_high: Crossover::new(MID_HIGH_HZ, sample_rate),
            low_phase: Biquad::all_pass(MID_HIGH_HZ, sample_rate),
        }
    }

    fn split(&mut self, x: f64) -> [f64; 3] {
        let (low, above_low) = self.low_mid.split(x);
        let (mid, high) = self.mid_high.split(above_low);
        [self.low_phase.step(low), mid, high]
    }
}

/// A deck's isolator.
pub struct Isolator {
    channels: [ThreeWay; 2],
    low: Smoothed,
    mid: Smoothed,
    high: Smoothed,
    /// How far into the path: 0 bypassed, 1 the isolator's output alone.
    engaged: Smoothed,
}

impl Isolator {
    pub fn new(sample_rate: u32) -> Self {
        let unity = || Smoothed::new(1.0, sample_rate, GLIDE_MS);
        Self {
            channels: [ThreeWay::new(f64::from(sample_rate.max(1))); 2],
            low: unity(),
            mid: unity(),
            high: unity(),
            engaged: Smoothed::new(0.0, sample_rate, GLIDE_MS),
        }
    }

    /// Processes interleaved stereo in place. `None` leaves the deck's signal untouched.
    pub fn process(&mut self, frames: &mut [f32], target: Option<Bands>) {
        let engaged_target = if target.is_some() { 1.0 } else { 0.0 };
        let bands = target.unwrap_or(Bands::UNITY);
        for frame in frames.chunks_exact_mut(2) {
            // The crossovers run even while bypassed so their state is warm when they come back in.
            let engaged = f64::from(self.engaged.step(engaged_target));
            let gains = [self.low.step(bands.low), self.mid.step(bands.mid), self.high.step(bands.high)].map(f64::from);
            for (sample, channel) in frame.iter_mut().zip(&mut self.channels) {
                let dry = f64::from(*sample);
                let split = channel.split(dry);
                if engaged > 0.0 {
                    let wet: f64 = split.iter().zip(gains).map(|(band, gain)| band * gain).sum();
                    *sample = (dry + (wet - dry) * engaged) as f32;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48_000;

    fn with(low: f32, mid: f32, high: f32) -> Option<Bands> {
        Some(Bands { low, mid, high })
    }

    /// RMS of the settled output for a sine at `hz`, relative to the input's. RMS rather than peak,
    /// since near Nyquist a sine's samples can all miss its peaks.
    fn level_at(hz: f64, bands: Option<Bands>) -> f64 {
        const AMPLITUDE: f64 = 0.25;
        let mut iso = Isolator::new(RATE);
        let frames = RATE as usize;
        let mut buf: Vec<f32> = (0..frames)
            .flat_map(|i| {
                let s = (2.0 * std::f64::consts::PI * hz * i as f64 / f64::from(RATE)).sin() * AMPLITUDE;
                [s as f32, s as f32]
            })
            .collect();
        iso.process(&mut buf, bands);
        let tail = &buf[buf.len() / 2..];
        let rms = (tail.iter().map(|s| f64::from(*s).powi(2)).sum::<f64>() / tail.len() as f64).sqrt();
        rms / (AMPLITUDE / std::f64::consts::SQRT_2)
    }

    fn db(gain: f64) -> f64 {
        20.0 * gain.log10()
    }

    #[test]
    fn bypassed_is_exactly_the_input() {
        let mut iso = Isolator::new(RATE);
        let input: Vec<f32> = (0..4096).map(|i| ((i % 300) as f32 / 300.0) - 0.5).collect();
        let mut out = input.clone();
        iso.process(&mut out, None);
        assert_eq!(out, input);
    }

    #[test]
    fn every_band_at_unity_is_flat() {
        for hz in [40.0, 100.0, 200.0, 400.0, 1000.0, 2500.0, 5000.0, 12_000.0] {
            let level = db(level_at(hz, Some(Bands::UNITY)));
            assert!(level.abs() < 0.1, "{hz} Hz is {level:.2} dB with every band at unity");
        }
    }

    #[test]
    fn killed_low_removes_the_bass_and_keeps_the_rest() {
        assert!(db(level_at(50.0, with(0.0, 1.0, 1.0))) < -45.0, "50 Hz should be gone");
        assert!(db(level_at(100.0, with(0.0, 1.0, 1.0))) < -20.0, "100 Hz should be well down");
        assert!((db(level_at(200.0, with(0.0, 1.0, 1.0))) + 6.0).abs() < 0.5, "the crossover is 6 dB down");
        assert!(db(level_at(1000.0, with(0.0, 1.0, 1.0))).abs() < 0.1, "1 kHz is untouched");
    }

    #[test]
    fn killed_mid_keeps_the_bass_and_the_highs() {
        assert!(db(level_at(700.0, with(1.0, 0.0, 1.0))) < -20.0, "700 Hz should be well down");
        assert!(db(level_at(40.0, with(1.0, 0.0, 1.0))).abs() < 0.5, "40 Hz is untouched");
        assert!(db(level_at(12_000.0, with(1.0, 0.0, 1.0))).abs() < 0.5, "12 kHz is untouched");
    }

    #[test]
    fn killed_high_removes_the_top_and_keeps_the_rest() {
        assert!(db(level_at(12_000.0, with(1.0, 1.0, 0.0))) < -45.0, "12 kHz should be gone");
        assert!((db(level_at(2500.0, with(1.0, 1.0, 0.0))) + 6.0).abs() < 0.5, "the crossover is 6 dB down");
        assert!(db(level_at(400.0, with(1.0, 1.0, 0.0))).abs() < 0.1, "400 Hz is untouched");
    }

    #[test]
    fn a_band_at_full_boost_is_six_db_up() {
        let level = db(level_at(50.0, with(MAX_BAND_GAIN, 1.0, 1.0)));
        assert!((level - 6.0).abs() < 0.2, "50 Hz is {level:.2} dB with the low at full boost");
    }

    #[test]
    fn a_setting_is_clamped_and_can_be_taken_out_of_the_path() {
        let setting = IsolatorSetting::bypassed();
        assert_eq!(setting.get(), None);
        setting.set(with(-1.0, f32::NAN, 9.0));
        assert_eq!(setting.get(), with(0.0, 1.0, MAX_BAND_GAIN));
        setting.set(None);
        assert_eq!(setting.get(), None);
    }

    #[test]
    fn going_into_the_path_does_not_click() {
        let mut iso = Isolator::new(RATE);
        let mut buf: Vec<f32> = (0..RATE as usize)
            .flat_map(|i| {
                let s = (2.0 * std::f64::consts::PI * 60.0 * i as f64 / f64::from(RATE)).sin();
                [s as f32 * 0.8, s as f32 * 0.8]
            })
            .collect();
        let (bypassed, rest) = buf.split_at_mut(RATE as usize);
        iso.process(bypassed, None);
        iso.process(rest, Some(Bands::UNITY));
        let largest = buf
            .chunks_exact(2)
            .zip(buf.chunks_exact(2).skip(1))
            .map(|(a, b)| (b[0] - a[0]).abs())
            .fold(0.0_f32, f32::max);
        // A 60 Hz sine at 0.8 moves by at most 0.0063 a frame at 48 kHz.
        assert!(largest < 0.01, "largest step {largest}");
    }
}
