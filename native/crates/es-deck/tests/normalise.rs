mod common;

use common::*;

const MINUS_6_DB: f64 = 0.501_187;

fn settled_level(rig: &Rig) -> f64 {
    let out = rig.pull(8192);
    f64::from(out[out.len() - 2].abs())
}

fn wait_for_level(rig: &Rig, expected: f64) {
    wait_for(|| (settled_level(rig) - expected).abs() < 0.002);
}

#[test]
fn a_normalised_track_peaks_at_the_target() {
    let rig = Rig::new();
    rig.engine.normalise_to(-6.0);
    rig.load(&dc("normalise-target", RATE * 30));
    rig.engine.play(0);
    wait_for_level(&rig, MINUS_6_DB);
}

#[test]
fn normalising_rescales_a_track_already_loaded() {
    let rig = Rig::new();
    rig.load(&dc("normalise-loaded", RATE * 30));
    rig.engine.play(0);
    let untouched = settled_level(&rig);
    assert!((untouched - 26_000.0 / 32_768.0).abs() < 0.002, "off, the deck plays as recorded: {untouched}");

    rig.engine.normalise_to(-6.0);
    wait_for_level(&rig, MINUS_6_DB);

    rig.engine.stop_normalising();
    let restored = settled_level(&rig);
    assert!((restored - untouched).abs() < 0.002, "stopping gives the recorded level back: {restored}");
}

#[test]
fn a_quiet_track_is_lifted_to_the_target() {
    let rig = Rig::new();
    rig.engine.normalise_to(-6.0);
    rig.load(&wav("normalise-quiet", RATE * 30, |_| 4_000));
    rig.engine.play(0);
    wait_for_level(&rig, MINUS_6_DB);
}
