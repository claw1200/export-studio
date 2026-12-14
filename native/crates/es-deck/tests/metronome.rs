//! The metronome clicks on the frames where the deck plays its beats, with the downbeat's click
//! on each bar's first.
mod common;

use common::*;

const BEAT_FRAMES: usize = RATE as usize / 2;
const DOWNBEAT_LEVEL: i16 = 20_000;
const BEAT_LEVEL: i16 = 10_000;
const CLICK_FRAMES: u32 = 200;

#[derive(Debug, PartialEq)]
enum Click {
    Downbeat,
    Beat,
}

/// A silent track with a 120 BPM grid whose first beat starts a bar, and the metronome on it.
fn metronome_rig(name: &str) -> Rig {
    let rig = Rig::new();
    rig.load(&wav(&format!("{name}-silence"), RATE * 8, |_| 0));
    let beats = 16;
    let times: Vec<f64> = (0..beats).map(|i| i as f64 * 500.0).collect();
    let places: Vec<u8> = (0..beats).map(|i| (i % 4 + 1) as u8).collect();
    rig.engine.set_beatgrid(0, &times, &vec![120.0; beats], &places);
    let downbeat = wav(&format!("{name}-downbeat"), CLICK_FRAMES, |_| DOWNBEAT_LEVEL);
    let beat = wav(&format!("{name}-beat"), CLICK_FRAMES, |_| BEAT_LEVEL);
    rig.engine.set_metronome_sounds(&downbeat, &beat).unwrap();
    rig.engine.set_metronome(Some(0));
    rig
}

/// Where each click starts in `out`, and which it is.
fn clicks(out: &[f32]) -> Vec<(usize, Click)> {
    let threshold = f32::from(BEAT_LEVEL) / 32768.0 / 2.0;
    let between = f32::from(BEAT_LEVEL + DOWNBEAT_LEVEL) / 2.0 / 32768.0;
    let mut found = Vec::new();
    let mut quiet = usize::MAX;
    for (i, frame) in out.chunks_exact(2).enumerate() {
        if frame[0] < threshold {
            quiet = quiet.saturating_add(1);
            continue;
        }
        if quiet > CLICK_FRAMES as usize {
            found.push((i, if frame[0] > between { Click::Downbeat } else { Click::Beat }));
        }
        quiet = 0;
    }
    found
}

fn gaps(found: &[(usize, Click)]) -> Vec<usize> {
    found.windows(2).map(|pair| pair[1].0 - pair[0].0).collect()
}

#[test]
fn every_beat_clicks_a_beat_apart_with_the_downbeat_on_each_bar() {
    let rig = metronome_rig("bars");
    rig.engine.play(0);
    let found = clicks(&rig.pull(BEAT_FRAMES * 6 - 100));
    let kinds: Vec<&Click> = found.iter().map(|(_, kind)| kind).collect();
    use Click::*;
    assert_eq!(kinds, [&Downbeat, &Beat, &Beat, &Beat, &Downbeat, &Beat]);
    assert!(gaps(&found).iter().all(|&gap| gap == BEAT_FRAMES), "{:?}", gaps(&found));
}

#[test]
fn starting_between_beats_waits_for_the_next() {
    let rig = metronome_rig("between");
    rig.engine.seek(0, 250.0);
    rig.settle_ring();
    rig.engine.play(0);
    let found = clicks(&rig.pull(BEAT_FRAMES * 2));
    assert_eq!(found.len(), 2, "{found:?}");
    assert_eq!(found[0].1, Click::Beat, "beat 2 of the bar, at 500 ms");
    assert_eq!(found[1].0 - found[0].0, BEAT_FRAMES);
}

#[test]
fn a_loop_on_a_downbeat_clicks_it_on_every_pass() {
    let rig = metronome_rig("loop");
    rig.engine.set_loop(0, 2_000.0, 2_500.0, true);
    rig.settle_ring();
    rig.engine.play(0);
    let found = clicks(&rig.pull(BEAT_FRAMES * 4 - 100));
    assert!(found.iter().all(|(_, kind)| *kind == Click::Downbeat), "{found:?}");
    assert_eq!(found.len(), 4);
    assert!(gaps(&found).iter().all(|&gap| gap == BEAT_FRAMES), "{:?}", gaps(&found));
}

#[test]
fn turning_it_off_stops_the_clicks() {
    let rig = metronome_rig("off");
    rig.engine.set_metronome(None);
    rig.engine.play(0);
    assert!(clicks(&rig.pull(BEAT_FRAMES * 3)).is_empty());
}

#[test]
fn clicks_keep_the_decks_tempo_resampled_or_stretched() {
    for master_tempo in [false, true] {
        let rig = metronome_rig(&format!("tempo-{master_tempo}"));
        rig.engine.set_master_tempo(0, master_tempo);
        rig.engine.set_tempo(0, 1.25);
        rig.engine.play(0);
        let found = clicks(&rig.pull(BEAT_FRAMES * 5));
        let tempo_beat = BEAT_FRAMES as f64 / 1.25;
        assert!(found.len() >= 5, "{found:?}");
        let off_tempo = gaps(&found).into_iter().any(|gap| (gap as f64 - tempo_beat).abs() > 2.0);
        assert!(!off_tempo, "master tempo {master_tempo}: {:?}", gaps(&found));
    }
}
