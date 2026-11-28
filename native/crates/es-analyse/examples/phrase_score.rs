//! Scores our sections against the phrases set by hand on the tracks of the "phrase examples"
//! playlist. Each track is compared only with itself: its own phrases against the sections we find
//! on its own grid. A quarter of the tracks are held out: only their totals are shown, so tuning
//! against the rest can be checked for overfitting. Reads a snapshot of the installed library and
//! changes nothing. See `PHRASE_TUNING.md` beside this crate's manifest.
//! `cargo run --release -p es-analyse --example phrase_score [-- <title words> | --search |
//! --on-your-starts]`: with title words, prints those tracks' phrases beside ours; with
//! `--search`, looks for a better tuning; with `--on-your-starts`, labels the hand-set phrases
//! themselves, to score labelling apart from placing starts.

use std::collections::{BTreeMap, HashSet};
use std::path::Path;

use es_analyse::structure::{name_sections, segment, BeatFeatures, BeatIndex, Section, SectionKind, Tuning};
use es_analyse::{decode_mono, Beat, SAMPLE_RATE};
use rayon::prelude::*;
use rb_anlz::decode::{self, Tags};
use rb_anlz::phrase::{self, Mood, PhraseKind, SongStructure};
use rb_library::{Library, PlaylistKind, Track};

#[path = "tunings/mod.rs"]
mod tunings;
use tunings::settings;

const PLAYLIST: &str = "phrase examples";
const BEATS_PER_BAR: usize = 4;
/// How far a start may be from the hand-set one and still be found.
const TOLERANCES: [(&str, usize); 2] = [("exact", 0), ("within a bar", BEATS_PER_BAR)];
const HELD_OUT_ONE_IN: u64 = 4;
/// How much a setting must raise the search's objective for the search to take it.
const SEARCH_MIN_GAIN: f64 = 0.001;

/// The labels a track is judged on: up and down are too often a matter of taste to tell apart.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LabelGroup {
    Intro,
    BuildOrBreakdown,
    Drop,
    Outro,
}

impl LabelGroup {
    const ALL: [Self; 4] = [Self::Intro, Self::BuildOrBreakdown, Self::Drop, Self::Outro];

    fn of(kind: SectionKind) -> Self {
        match kind {
            SectionKind::Intro => Self::Intro,
            SectionKind::Build | SectionKind::Breakdown => Self::BuildOrBreakdown,
            SectionKind::Drop => Self::Drop,
            SectionKind::Outro => Self::Outro,
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Intro => "intro",
            Self::BuildOrBreakdown => "build/breakdown",
            Self::Drop => "drop",
            Self::Outro => "outro",
        }
    }
}

/// Where a hand-set phrase start sits: the first, a change of kind, or a split within one kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum StartSort {
    First,
    KindChange,
    SameKindSplit,
}

impl StartSort {
    const ALL: [Self; 3] = [Self::First, Self::KindChange, Self::SameKindSplit];

    fn name(self) -> &'static str {
        match self {
            Self::First => "first phrase",
            Self::KindChange => "kind changes",
            Self::SameKindSplit => "same-kind splits",
        }
    }
}

struct Start {
    beat: BeatIndex,
    kind: SectionKind,
}

struct Scored {
    title: String,
    held_out: bool,
    theirs: Vec<Start>,
    ours: Vec<Section>,
    end_beat: BeatIndex,
    features: BeatFeatures,
    written_by_rekordbox: bool,
}

/// A fixed quarter of the tracks, chosen by id so adding tracks leaves the others where they were.
fn held_out(id: &str) -> bool {
    let fnv =
        id.bytes().fold(0xcbf2_9ce4_8422_2325u64, |hash, byte| (hash ^ u64::from(byte)).wrapping_mul(0x100_0000_01b3));
    fnv % HELD_OUT_ONE_IN == 0
}

/// Whether rekordbox wrote these phrases rather than this app: the app writes only the high mood,
/// every numbered kind as its first variant, and no fill-ins.
fn written_by_rekordbox(structure: &SongStructure) -> bool {
    structure.mood != Mood::High
        || structure.phrases.iter().any(|p| p.variant.is_some_and(|v| v != 1) || p.fill_in_beat.is_some())
}

/// The hand-set phrases' kinds in our words; mid and low moods' verses and bridges read as the
/// high-mood kinds nearest them.
fn kind_of(kind: Option<PhraseKind>) -> SectionKind {
    match kind {
        Some(PhraseKind::Up | PhraseKind::Verse) => SectionKind::Build,
        Some(PhraseKind::Chorus) => SectionKind::Drop,
        Some(PhraseKind::Down | PhraseKind::Bridge) => SectionKind::Breakdown,
        Some(PhraseKind::Outro) => SectionKind::Outro,
        Some(PhraseKind::Intro) | None => SectionKind::Intro,
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = Library::installed_path().ok_or("no installed rekordbox library")?;
    let lib = Library::open_snapshot(&path)?;
    let share = path.with_file_name("share");
    let playlists: Vec<_> = lib
        .playlists()?
        .into_iter()
        .filter(|node| node.kind != PlaylistKind::Folder && node.name.trim().eq_ignore_ascii_case(PLAYLIST))
        .collect();
    let [playlist] = playlists.as_slice() else {
        return Err(format!("expected one playlist called \"{PLAYLIST}\", found {}", playlists.len()).into());
    };
    let ids = lib.playlist_track_ids(&playlist.id)?;
    let tracks = lib.tracks(Some(&ids))?;
    println!("{} tracks in \"{PLAYLIST}\"\n", tracks.len());

    let results: Vec<Result<Scored, String>> = tracks.par_iter().map(|track| score(&share, track)).collect();
    let mut scored: Vec<Scored> = Vec::new();
    for result in results {
        match result {
            Ok(track) => scored.push(track),
            Err(skipped) => println!("skipped {skipped}"),
        }
    }
    match std::env::args().nth(1).as_deref() {
        Some("--search") => search(&mut scored),
        Some("--on-your-starts") => {
            for track in &mut scored {
                track.ours = name_sections(&track.features, &track.their_beats(), &Tuning::default());
            }
            report_all(scored);
        }
        Some(title_words) => timelines(&scored, title_words),
        None => report_all(scored),
    }
    Ok(())
}

fn report_all(scored: Vec<Scored>) {
    let (held, tuning): (Vec<Scored>, Vec<Scored>) = scored.into_iter().partition(|track| track.held_out);
    summary("Tuning", &tuning);
    summary("Held out", &held);
    report(&tuning);
}

fn score(share: &Path, track: &Track) -> Result<Scored, String> {
    let title = format!("{} - {}", track.artist, track.title);
    let analysis = |suffix| {
        let relative = track.analysis_path.as_deref()?;
        Tags::read(&rb_anlz::file(share, relative, suffix)?).ok()
    };
    let grid = analysis("DAT").as_ref().and_then(decode::beatgrid).ok_or(format!("{title}: no beatgrid"))?;
    let structure: SongStructure =
        analysis("EXT").as_ref().and_then(phrase::song_structure).ok_or(format!("{title}: no phrases"))?;
    let beats: Vec<Beat> = grid
        .times
        .iter()
        .zip(&grid.beats)
        .zip(&grid.bpms)
        .map(|((&time_ms, &number), &bpm)| Beat {
            number: u8::try_from(number).unwrap_or(0),
            tempo_x100: (bpm * 100.0).round() as u16,
            time_ms,
        })
        .collect();
    let mono = decode_mono(Path::new(&track.folder_path)).map_err(|e| format!("{title}: {e}"))?;
    let features = BeatFeatures::measure(&mono, f64::from(SAMPLE_RATE), &beats);
    let theirs = structure
        .phrases
        .iter()
        .map(|p| Start { beat: usize::from(p.first_beat).saturating_sub(1), kind: kind_of(p.kind) })
        .collect();
    Ok(Scored {
        title,
        held_out: held_out(&track.id),
        theirs,
        ours: segment(&features, &Tuning::default()),
        features,
        end_beat: usize::from(structure.end_beat).min(beats.len()),
        written_by_rekordbox: written_by_rekordbox(&structure),
    })
}

/// Each setting tried in turn, keeping whichever raises the tuning tracks' exact start F1 less
/// their worst label group's error, until none does. Held-out tracks are re-scored only to be shown beside it.
fn search(tracks: &mut [Scored]) {
    let mut best = Tuning::default();
    let mut best_scores = retuned(tracks, &best);
    println!("default: {}", best_scores.line());
    for round in 1..=3 {
        let mut improved = false;
        for (label, candidate) in settings(&best).into_iter().flatten() {
            let scores = retuned(tracks, &candidate);
            if scores.objective() > best_scores.objective() + SEARCH_MIN_GAIN {
                println!("round {round}, {label}: {}", scores.line());
                best = candidate;
                best_scores = scores;
                improved = true;
            }
        }
        if !improved {
            break;
        }
    }
    println!("\nbest: {best:#?}");
}

struct SearchScores {
    tuning_f1: f64,
    held_out_f1: f64,
    tuning_worst_label_error: f64,
    held_out_worst_label_error: f64,
}

impl SearchScores {
    /// Start placement and labelling weigh alike: each target is a share of beats or starts.
    fn objective(&self) -> f64 {
        self.tuning_f1 - self.tuning_worst_label_error
    }

    fn line(&self) -> String {
        format!(
            "start F1 {:.3}, held out {:.3}; worst label group error {:.1}%, held out {:.1}%",
            self.tuning_f1,
            self.held_out_f1,
            100.0 * self.tuning_worst_label_error,
            100.0 * self.held_out_worst_label_error
        )
    }
}

fn worst_label_error<'a>(tracks: impl IntoIterator<Item = &'a Scored> + Clone) -> f64 {
    group_errors(tracks).iter().map(|(_, error)| *error).fold(0.0, f64::max)
}

fn retuned(tracks: &mut [Scored], tuning: &Tuning) -> SearchScores {
    tracks.par_iter_mut().for_each(|track| track.ours = segment(&track.features, tuning));
    let (held, tune): (Vec<&Scored>, Vec<&Scored>) = tracks.iter().partition(|track| track.held_out);
    let mean = |set: &[&Scored], value: fn(&Scored) -> f64| {
        set.iter().map(|t| value(t)).sum::<f64>() / set.len().max(1) as f64
    };
    SearchScores {
        tuning_f1: mean(&tune, |t| t.boundary_f1(0)),
        held_out_f1: mean(&held, |t| t.boundary_f1(0)),
        tuning_worst_label_error: worst_label_error(tune.iter().copied()),
        held_out_worst_label_error: worst_label_error(held.iter().copied()),
    }
}

/// Hand-set starts paired one to one with ours no further than `tolerance` beats away, nearest
/// pairs first, as (theirs, ours) indices.
fn pairs(theirs: &[BeatIndex], ours: &[BeatIndex], tolerance: usize) -> Vec<(usize, usize)> {
    let mut candidates: Vec<(usize, usize, usize)> = theirs
        .iter()
        .enumerate()
        .flat_map(|(t, &a)| ours.iter().enumerate().map(move |(o, &b)| (a.abs_diff(b), t, o)))
        .filter(|&(distance, _, _)| distance <= tolerance)
        .collect();
    candidates.sort_unstable();
    let (mut used_theirs, mut used_ours) = (HashSet::new(), HashSet::new());
    let mut out = Vec::new();
    for (_, t, o) in candidates {
        if !used_theirs.contains(&t) && !used_ours.contains(&o) {
            used_theirs.insert(t);
            used_ours.insert(o);
            out.push((t, o));
        }
    }
    out
}

impl Scored {
    fn their_beats(&self) -> Vec<BeatIndex> {
        self.theirs.iter().map(|start| start.beat).collect()
    }

    fn our_beats(&self) -> Vec<BeatIndex> {
        self.ours.iter().map(|section| section.first_beat).collect()
    }

    fn sort_of(&self, index: usize) -> StartSort {
        match index {
            0 => StartSort::First,
            i if self.theirs[i].kind != self.theirs[i - 1].kind => StartSort::KindChange,
            _ => StartSort::SameKindSplit,
        }
    }

    fn boundary_f1(&self, tolerance: usize) -> f64 {
        let found = pairs(&self.their_beats(), &self.our_beats(), tolerance).len();
        f1(found, self.theirs.len(), self.ours.len())
    }

    /// Our kind and theirs on each beat both cover, inside their phrases.
    fn beat_kinds(&self) -> Vec<(SectionKind, SectionKind)> {
        let mut out = Vec::new();
        for (i, start) in self.theirs.iter().enumerate() {
            let end = self.theirs.get(i + 1).map_or(self.end_beat, |next| next.beat);
            for beat in start.beat..end {
                let ours = self.ours.iter().rev().find(|section| section.first_beat <= beat);
                if let Some(section) = ours {
                    out.push((start.kind, section.kind));
                }
            }
        }
        out
    }

    fn label_agreement(&self) -> f64 {
        let kinds = self.beat_kinds();
        kinds.iter().filter(|(theirs, ours)| theirs == ours).count() as f64 / kinds.len().max(1) as f64
    }

    fn group_agreement(&self) -> f64 {
        let kinds = self.beat_kinds();
        let agree = kinds.iter().filter(|(theirs, ours)| LabelGroup::of(*theirs) == LabelGroup::of(*ours)).count();
        agree as f64 / kinds.len().max(1) as f64
    }

    fn score(&self) -> f64 {
        (self.boundary_f1(0) + self.label_agreement()) / 2.0
    }
}

fn f1(found: usize, theirs: usize, ours: usize) -> f64 {
    if theirs + ours == 0 {
        1.0
    } else {
        2.0 * found as f64 / (theirs + ours) as f64
    }
}

fn percent(part: usize, whole: usize) -> String {
    format!("{:>5.1}%", 100.0 * part as f64 / whole.max(1) as f64)
}

/// Each label group's share of hand-set beats we label as another group, over every beat of the tracks.
fn group_errors<'a>(tracks: impl IntoIterator<Item = &'a Scored> + Clone) -> [(LabelGroup, f64); 4] {
    LabelGroup::ALL.map(|group| {
        let theirs: Vec<LabelGroup> = tracks
            .clone()
            .into_iter()
            .flat_map(Scored::beat_kinds)
            .filter(|(theirs, _)| LabelGroup::of(*theirs) == group)
            .map(|(_, ours)| LabelGroup::of(ours))
            .collect();
        let wrong = theirs.iter().filter(|&&ours| ours != group).count();
        (group, wrong as f64 / theirs.len().max(1) as f64)
    })
}

fn summary(name: &str, tracks: &[Scored]) {
    if tracks.is_empty() {
        return;
    }
    let mean = |value: fn(&Scored) -> f64| tracks.iter().map(value).sum::<f64>() / tracks.len() as f64;
    let per_track = |count: fn(&Scored) -> usize| tracks.iter().map(count).sum::<usize>() as f64 / tracks.len() as f64;
    println!("== {name}, {} tracks ==", tracks.len());
    println!("track score (mean)               {:.3}", mean(Scored::score));
    println!("start F1, exact (mean)           {:.3}   target 0.85", mean(|t| t.boundary_f1(0)));
    println!("start F1, within a bar           {:.3}", mean(|t| t.boundary_f1(BEATS_PER_BAR)));
    println!("label agreement (mean)           {:.3}", mean(Scored::label_agreement));
    println!("  build and breakdown as one     {:.3}", mean(Scored::group_agreement));
    let errors = group_errors(tracks);
    let cells: Vec<String> =
        errors.iter().map(|(group, error)| format!("{} {:.1}%", group.name(), 100.0 * error)).collect();
    println!("label error by group             {}   target each under 15%", cells.join(", "));
    println!(
        "phrases per track                yours {:.1}, ours {:.1}\n",
        per_track(|t| t.theirs.len()),
        per_track(|t| t.ours.len())
    );
}

/// Each track whose title holds `filter`, phrase by phrase in bars from its first beat.
fn timelines(tracks: &[Scored], filter: &str) {
    let bar = |beat: BeatIndex| beat as f64 / BEATS_PER_BAR as f64;
    for track in tracks.iter().filter(|t| t.title.to_lowercase().contains(&filter.to_lowercase())) {
        println!("\n{}{}", track.title, if track.held_out { " (held out)" } else { "" });
        let mut rows: Vec<(BeatIndex, String, String)> = Vec::new();
        for start in &track.theirs {
            rows.push((start.beat, start.kind.name().to_owned(), String::new()));
        }
        for section in &track.ours {
            match rows.iter_mut().find(|row| row.0 == section.first_beat) {
                Some(row) => row.2 = section.kind.name().to_owned(),
                None => rows.push((section.first_beat, String::new(), section.kind.name().to_owned())),
            }
        }
        rows.sort_by_key(|row| row.0);
        println!("  {:>7}  {:<10} {:<10}", "bar", "yours", "ours");
        for (beat, theirs, ours) in rows {
            println!("  {:>7.2}  {theirs:<10} {ours:<10}", bar(beat));
        }
    }
}

fn report(tracks: &[Scored]) {
    if tracks.is_empty() {
        return;
    }
    let ours: usize = tracks.iter().map(|t| t.ours.len()).sum();

    println!("\n== Your phrase starts we found ==");
    println!("{:<18} {:>6} {:>8} {:>14}", "", "count", "exact", "within a bar");
    for sort in StartSort::ALL {
        let mut found = [0usize; TOLERANCES.len()];
        let mut count = 0;
        for track in tracks {
            let theirs = track.their_beats();
            let ours = track.our_beats();
            let sorts: Vec<StartSort> = (0..theirs.len()).map(|i| track.sort_of(i)).collect();
            count += sorts.iter().filter(|&&s| s == sort).count();
            for (slot, (_, tolerance)) in TOLERANCES.iter().enumerate() {
                found[slot] += pairs(&theirs, &ours, *tolerance).iter().filter(|(t, _)| sorts[*t] == sort).count();
            }
        }
        println!("{:<18} {count:>6} {:>8} {:>14}", sort.name(), percent(found[0], count), percent(found[1], count));
    }
    let extra: usize =
        tracks.iter().map(|t| t.ours.len() - pairs(&t.their_beats(), &t.our_beats(), BEATS_PER_BAR).len()).sum();
    println!("our starts with none of yours within a bar: {extra} ({} of ours)", percent(extra, ours));

    let mut offsets: BTreeMap<i64, usize> = BTreeMap::new();
    for track in tracks {
        let (theirs, ours) = (track.their_beats(), track.our_beats());
        for (t, o) in pairs(&theirs, &ours, 2 * BEATS_PER_BAR) {
            let offset = i64::try_from(ours[o]).unwrap_or(0) - i64::try_from(theirs[t]).unwrap_or(0);
            if offset != 0 {
                *offsets.entry(offset).or_default() += 1;
            }
        }
    }
    println!("\n== Near misses: our start minus yours, in beats ==");
    for (offset, count) in &offsets {
        println!("  {offset:>+4}  {count}");
    }

    println!("\n== Labels, by beat: yours down, ours across ==");
    let mut confusion = [[0usize; 5]; 5];
    let index = |kind: SectionKind| SectionKind::ALL.iter().position(|&k| k == kind).unwrap_or(0);
    for (theirs, ours) in tracks.iter().flat_map(Scored::beat_kinds) {
        confusion[index(theirs)][index(ours)] += 1;
    }
    println!("{:<11}{}", "", SectionKind::ALL.iter().map(|k| format!("{:>10}", k.name())).collect::<String>());
    for (kind, row) in SectionKind::ALL.iter().zip(confusion) {
        let total: usize = row.iter().sum();
        let cells: String = row.iter().map(|&n| format!("{:>10}", percent(n, total))).collect();
        println!("{:<11}{cells}", kind.name());
    }

    println!("\n== Phrase lengths in bars: yours, ours ==");
    let lengths = |starts: Vec<BeatIndex>, end: BeatIndex| -> Vec<usize> {
        starts.iter().zip(starts.iter().skip(1).copied().chain([end])).map(|(a, b)| b.saturating_sub(*a)).collect()
    };
    let mut by_length: BTreeMap<String, (usize, usize)> = BTreeMap::new();
    let bars_of = |beats: usize| {
        if beats.is_multiple_of(BEATS_PER_BAR) {
            format!("{:>5}", beats / BEATS_PER_BAR)
        } else {
            format!("{:>5.2}", beats as f64 / BEATS_PER_BAR as f64)
        }
    };
    for track in tracks {
        let theirs = lengths(track.their_beats(), track.end_beat);
        let ours = lengths(track.our_beats(), track.end_beat);
        // The last phrase runs to the track's end, so its length says nothing about phrasing.
        for &beats in &theirs[..theirs.len().saturating_sub(1)] {
            by_length.entry(bars_of(beats)).or_default().0 += 1;
        }
        for &beats in &ours[..ours.len().saturating_sub(1)] {
            by_length.entry(bars_of(beats)).or_default().1 += 1;
        }
    }
    for (bars, (theirs, ours)) in by_length.iter().filter(|(_, (t, o))| t + o >= 3) {
        println!("  {bars}  {theirs:>4} {ours:>4}");
    }

    let mut by_score: Vec<&Scored> = tracks.iter().collect();
    by_score.sort_by(|a, b| a.score().total_cmp(&b.score()));
    let by_rekordbox = tracks.iter().filter(|t| t.written_by_rekordbox).count();
    println!("\n== Tracks, worst first ({by_rekordbox} with phrases rekordbox wrote, marked rb) ==");
    println!("{:>6} {:>8} {:>8} {:>7} {:>5}     track", "score", "F1 exact", "F1 bar", "labels", "y/o");
    for track in by_score {
        println!(
            "{:>6.3} {:>8.3} {:>8.3} {:>7.3} {:>2}/{:<2} {:<3} {}",
            track.score(),
            track.boundary_f1(0),
            track.boundary_f1(BEATS_PER_BAR),
            track.label_agreement(),
            track.theirs.len(),
            track.ours.len(),
            if track.written_by_rekordbox { "rb" } else { "" },
            track.title
        );
    }
}
