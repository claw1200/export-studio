//! Scores auto cue against the DJ's own memory cues on the tracks of the app's cue palette, or of
//! a playlist. Sections are found on each track's own grid, as the app does.
//!
//! Two scores: in-sample, the style learnt from every track and placed back on them, which should
//! give back nearly what the DJ did; and cross-validated, each fifth of the tracks cued by a style
//! learnt from the other four fifths, which is how it does on tracks it hasn't seen. Targets are
//! held against the cross-validated score. Automatic cues are left out of the DJ's.
//! `cargo run --release -p es-analyse --example cue_score [-- <title words> | --style] [--playlist <name>]`
//! `--style` shows the style learnt from every track.

use std::collections::HashSet;

use es_analyse::cue_style::{CuedTrack, MemoryCueStyle, MEMORY_CUE_LIMIT};
use es_analyse::structure::{segment, BeatFeatures, BeatIndex, Section, Tuning};
use es_analyse::{beat_of_cue, decode_mono, SAMPLE_RATE};
use rayon::prelude::*;
use rb_library::write::AUTO_CUE_COMMENT;
use rb_library::Track;

#[path = "library/mod.rs"]
mod library;
use library::{audio, fold_of, title, Share, Snapshot};

const FOLDS: u64 = 5;
const BEATS_PER_BAR: usize = 4;
const MEMORY_KIND: i64 = 0;
const RECALL_TARGET: f64 = 0.85;
const MISPLACED_TARGET: f64 = 0.15;

struct Cued {
    title: String,
    fold: u64,
    sections: Vec<Section>,
    beat_count: usize,
    cues: HashSet<BeatIndex>,
}

impl Cued {
    fn training(&self) -> CuedTrack {
        CuedTrack { sections: self.sections.clone(), beat_count: self.beat_count, cues: self.cues.clone() }
    }
}

#[derive(Default, Clone, Copy)]
struct Score {
    theirs: usize,
    placed: usize,
    found: usize,
    within_a_bar: usize,
}

impl Score {
    fn of(theirs: &HashSet<BeatIndex>, placed: &[BeatIndex]) -> Self {
        let near = |beat: BeatIndex| theirs.iter().any(|&cue| cue.abs_diff(beat) <= BEATS_PER_BAR);
        Self {
            theirs: theirs.len(),
            placed: placed.len(),
            found: placed.iter().filter(|beat| theirs.contains(beat)).count(),
            within_a_bar: placed.iter().filter(|&&beat| near(beat)).count(),
        }
    }

    fn add(self, other: Self) -> Self {
        Self {
            theirs: self.theirs + other.theirs,
            placed: self.placed + other.placed,
            found: self.found + other.found,
            within_a_bar: self.within_a_bar + other.within_a_bar,
        }
    }

    fn recall(&self) -> f64 {
        self.found as f64 / self.theirs.max(1) as f64
    }

    fn misplaced(&self) -> f64 {
        (self.placed - self.found) as f64 / self.placed.max(1) as f64
    }

    fn line(&self) -> String {
        format!(
            "your cues found {:>5.1}% (target {:.0}%+), ours where you had none {:>5.1}% (target under {:.0}%), \
             within a bar {:>5.1}%, {} of yours, {} of ours",
            100.0 * self.recall(),
            100.0 * RECALL_TARGET,
            100.0 * self.misplaced(),
            100.0 * MISPLACED_TARGET,
            100.0 * self.within_a_bar as f64 / self.placed.max(1) as f64,
            self.theirs,
            self.placed,
        )
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let playlist = args.iter().position(|arg| arg == "--playlist").and_then(|at| args.get(at + 1));
    let title_words = args.first().filter(|arg| !arg.starts_with("--"));

    let snapshot = Snapshot::open()?;
    let (tracks, source) = match playlist {
        Some(name) => (snapshot.playlist_tracks(name)?, format!("\"{name}\"")),
        None => (snapshot.cue_palette()?, "the cue palette".to_owned()),
    };
    let with_cues: Vec<(Track, Vec<i64>)> = tracks
        .into_iter()
        .map(|track| {
            let cues = snapshot.lib.cues(&track.id)?;
            let own = cues.into_iter().filter(|cue| cue.kind == MEMORY_KIND && cue.comment != AUTO_CUE_COMMENT);
            Ok((track, own.map(|cue| cue.start_ms).collect()))
        })
        .collect::<Result<_, rb_library::Error>>()?;
    let results: Vec<Result<Cued, String>> =
        with_cues.par_iter().map(|(track, cues_ms)| measure(&snapshot.share, track, cues_ms)).collect();
    let mut cued = Vec::new();
    for result in results {
        match result {
            Ok(track) if !track.cues.is_empty() => cued.push(track),
            Ok(track) => println!("skipped {}: no memory cues of yours", track.title),
            Err(skipped) => println!("skipped {skipped}"),
        }
    }
    println!("{} tracks with your memory cues in {source}\n", cued.len());

    let in_sample = place_learnt_from(&cued, |_| true);
    let cross_validated: Vec<Vec<BeatIndex>> = {
        let by_fold: Vec<Vec<Vec<BeatIndex>>> =
            (0..FOLDS).into_par_iter().map(|fold| place_learnt_from(&cued, |track| track.fold != fold)).collect();
        cued.iter().enumerate().map(|(index, track)| by_fold[track.fold as usize][index].clone()).collect()
    };

    if args.iter().any(|arg| arg == "--style") {
        report_style(&cued);
        return Ok(());
    }
    if let Some(words) = title_words {
        timelines(&cued, &cross_validated, words);
        return Ok(());
    }
    let total = |placed: &[Vec<BeatIndex>]| {
        cued.iter().zip(placed).fold(Score::default(), |sum, (track, placed)| sum.add(Score::of(&track.cues, placed)))
    };
    println!("in-sample        {}", total(&in_sample).line());
    println!("cross-validated  {}", total(&cross_validated).line());
    report_tracks(&cued, &cross_validated);
    Ok(())
}

fn measure(share: &Share, track: &Track, cues_ms: &[i64]) -> Result<Cued, String> {
    let title = title(track);
    let grid = share.grid(track).ok_or(format!("{title}: no beatgrid"))?;
    let mono = decode_mono(audio(track)).map_err(|e| format!("{title}: {e}"))?;
    let features = BeatFeatures::measure(&mono, f64::from(SAMPLE_RATE), &grid);
    let cues = cues_ms.iter().filter_map(|&ms| beat_of_cue(&grid, ms as f64)).collect();
    Ok(Cued {
        title,
        fold: fold_of(&track.id, FOLDS),
        sections: segment(&features, &Tuning::default()),
        beat_count: grid.len(),
        cues,
    })
}

/// For every track, where a style learnt from the tracks `learns_from` picks places its cues.
fn place_learnt_from(tracks: &[Cued], learns_from: impl Fn(&Cued) -> bool) -> Vec<Vec<BeatIndex>> {
    let training: Vec<CuedTrack> = tracks.iter().filter(|track| learns_from(track)).map(Cued::training).collect();
    let style = MemoryCueStyle::learn(&training);
    tracks.iter().map(|track| style.place(&track.sections, MEMORY_CUE_LIMIT)).collect()
}

fn report_style(tracks: &[Cued]) {
    let style = MemoryCueStyle::learn(&tracks.iter().map(Cued::training).collect::<Vec<_>>());
    println!(
        "Cues where you cue {:.0}% of the time or more, at least {} bars apart\n",
        100.0 * style.cue_line,
        style.closest_cues / BEATS_PER_BAR
    );
    println!("{:>11} {:>9}   section start", "you cue it", "of");
    for learnt in &style.starts {
        println!("{:>10.0}% {:>4} of {:<4} {}", 100.0 * learnt.likelihood, learnt.cued, learnt.seen, learnt.start);
    }
}

fn report_tracks(tracks: &[Cued], placed: &[Vec<BeatIndex>]) {
    let mut rows: Vec<(Score, &str)> = tracks
        .iter()
        .zip(placed)
        .map(|(track, placed)| (Score::of(&track.cues, placed), track.title.as_str()))
        .collect();
    rows.sort_by(|a, b| {
        let badness = |score: &Score| (score.theirs - score.found) + (score.placed - score.found);
        badness(&b.0).cmp(&badness(&a.0))
    });
    println!("\n== Tracks, most wrong cues first (cross-validated) ==");
    println!("{:>6} {:>6} {:>7}   track", "found", "missed", "extra");
    for (score, title) in rows {
        println!("{:>6} {:>6} {:>7}   {title}", score.found, score.theirs - score.found, score.placed - score.found);
    }
}

/// Each track whose title holds `words`, section by section in bars, with your cues and ours.
fn timelines(tracks: &[Cued], placed: &[Vec<BeatIndex>], words: &str) {
    let bar = |beat: BeatIndex| beat as f64 / BEATS_PER_BAR as f64;
    for (track, placed) in tracks.iter().zip(placed) {
        if !track.title.to_lowercase().contains(&words.to_lowercase()) {
            continue;
        }
        println!("\n{}", track.title);
        let mut beats: Vec<BeatIndex> = track.sections.iter().map(|section| section.first_beat).collect();
        beats.extend(track.cues.iter().chain(placed));
        beats.sort_unstable();
        beats.dedup();
        println!("  {:>7}  {:<10} {:>5} {:>5}", "bar", "section", "yours", "ours");
        for beat in beats {
            let section = track.sections.iter().find(|section| section.first_beat == beat);
            let mark = |cued: bool| if cued { "cue" } else { "" };
            println!(
                "  {:>7.2}  {:<10} {:>5} {:>5}",
                bar(beat),
                section.map_or("", |section| section.kind.name()),
                mark(track.cues.contains(&beat)),
                mark(placed.contains(&beat))
            );
        }
    }
}
