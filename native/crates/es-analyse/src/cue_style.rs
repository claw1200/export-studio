//! A DJ's way of placing cues, learnt from tracks they have cued and replayed on new ones. Cues
//! are tied to sections rather than to bar counts from the top, because no two tracks share a
//! layout.
//!
//! Memory cues are learnt as how often the DJ cues each sort of section start: a drop after a
//! build, a breakdown after a drop where the music changes more than usual, a drop carried on
//! after a long run of it. A sort seen on few tracks leans on the broader sort it belongs to. A new
//! track is cued on the sorts the DJ cues often enough, the likeliest first and no closer together
//! than the DJ puts cues, up to the limit, so a long track keeps its likeliest cues.
//!
//! Hot cues learn one rule per pad, each a number of bars from the start of some section: "16 bars
//! before the first drop", "on the second breakdown". Learning is greedy: every rule that gives a
//! single cue is tried on every cued track, and the one that most raises the F1 score of its cues
//! against the DJ's is kept.

use std::collections::{BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::structure::{BeatIndex, Beats, Section, SectionKind, StandardDeviations};

pub type BarOffset = i32;
pub type Bars = u16;
/// A hot cue's pad, as rekordbox numbers it in a cue's kind.
pub type HotCueSlot = u8;

const BEATS_PER_BAR: i64 = 4;
pub const MEMORY_CUE_LIMIT: usize = 10;
const OFFSETS: [BarOffset; 9] = [-32, -16, -8, -4, 0, 4, 8, 16, 32];
const REPEATS: [Bars; 3] = [8, 16, 32];
const LATEST_OCCURRENCE: u8 = 4;
/// Cues nearer than this to one already placed are left out.
const MIN_GAP_BEATS: usize = 4;
const BROADER_START_WEIGHT: f64 = 4.0;
const SELDOM: f64 = 0.05;
const LONG_RUN_BARS: usize = 32;
const CUE_LINES: [f64; 7] = [0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55];

/// Which of the sections of a kind a rule counts from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Which {
    /// 1-based.
    Nth(u8),
    Last,
    Every,
}

/// Whether a rule counts every section of its kind, or only those that start a run of the kind,
/// so a drop phrased as two sections counts once.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Counting {
    EverySection,
    RunStarts,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CueRule {
    /// `None` counts sections of every kind.
    pub kind: Option<SectionKind>,
    pub counting: Counting,
    pub which: Which,
    pub bars_from_start: BarOffset,
    /// Cue again this many bars on, and on, until the section ends.
    pub then_every: Option<Bars>,
}

impl CueRule {
    /// The beats this rule cues on a track with these sections and this many beats.
    pub fn place(&self, sections: &[Section], beat_count: usize) -> Vec<BeatIndex> {
        let starts_a_run = |index: usize| index == 0 || sections[index - 1].kind != sections[index].kind;
        let matching: Vec<&Section> = sections
            .iter()
            .enumerate()
            .filter(|&(index, section)| {
                self.kind.is_none_or(|kind| section.kind == kind)
                    && (self.counting == Counting::EverySection || starts_a_run(index))
            })
            .map(|(_, section)| section)
            .collect();
        let anchors: Vec<&Section> = match self.which {
            Which::Every => matching,
            Which::Last => matching.last().copied().into_iter().collect(),
            Which::Nth(n) => matching.get(usize::from(n).saturating_sub(1)).copied().into_iter().collect(),
        };
        anchors
            .iter()
            .flat_map(|section| {
                let first = i64::try_from(section.first_beat).unwrap_or(i64::MAX);
                let end = first.saturating_add(i64::try_from(section.beats).unwrap_or(0));
                let step = self.then_every.map(|bars| i64::from(bars) * BEATS_PER_BAR);
                let start = first + i64::from(self.bars_from_start) * BEATS_PER_BAR;
                std::iter::successors(Some(start), move |&beat| step.map(|step| beat + step).filter(|&next| next < end))
            })
            .filter_map(|beat| usize::try_from(beat).ok().filter(|&beat| beat < beat_count))
            .collect()
    }

    fn gives_one_cue(&self) -> bool {
        self.which != Which::Every && self.then_every.is_none()
    }
}

/// One track's sections and the cues the DJ put on it, of the kind being learnt.
pub struct CuedTrack {
    pub sections: Vec<Section>,
    pub beat_count: usize,
    pub cues: HashSet<BeatIndex>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Learning {
    /// The share of training tracks a rule must find a cue on to be kept, so that a coincidence on
    /// one or two tracks isn't learnt as a habit.
    pub least_track_share: f64,
}

impl Default for Learning {
    fn default() -> Self {
        Self { least_track_share: 0.1 }
    }
}

/// A rule kept by learning, with how often it found the DJ's cues.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LearntRule {
    pub rule: CueRule,
    pub cues_found: usize,
    pub cues_misplaced: usize,
}

fn every_rule() -> Vec<CueRule> {
    let kinds = std::iter::once(None).chain(SectionKind::ALL.into_iter().map(Some));
    let whiches: Vec<Which> = (1..=LATEST_OCCURRENCE).map(Which::Nth).chain([Which::Last, Which::Every]).collect();
    let kinds: Vec<Option<SectionKind>> = kinds.collect();
    let mut rules = Vec::new();
    for &kind in &kinds {
        for counting in [Counting::EverySection, Counting::RunStarts] {
            for &which in &whiches {
                for &bars_from_start in &OFFSETS {
                    rules.push(CueRule { kind, counting, which, bars_from_start, then_every: None });
                }
                for &bars in &REPEATS {
                    rules.push(CueRule { kind, counting, which, bars_from_start: 0, then_every: Some(bars) });
                }
            }
        }
    }
    rules
}

/// The rules that find the most of the DJ's cues, most valuable first, at most `limit` of them.
fn learn_rules(
    tracks: &[CuedTrack],
    learning: &Learning,
    limit: usize,
    allowed: impl Fn(&CueRule) -> bool,
) -> Vec<LearntRule> {
    let candidates: Vec<(CueRule, Vec<Vec<BeatIndex>>)> = every_rule()
        .into_iter()
        .filter(|rule| allowed(rule))
        .map(|rule| (rule, tracks.iter().map(|track| rule.place(&track.sections, track.beat_count)).collect()))
        .collect();
    let cue_count: usize = tracks.iter().map(|track| track.cues.len()).sum();
    let least_tracks = (learning.least_track_share * tracks.len() as f64).ceil() as usize;
    let mut placed: Vec<HashSet<BeatIndex>> = vec![HashSet::new(); tracks.len()];
    let (mut found_so_far, mut placed_so_far) = (0, 0);
    let mut kept = Vec::new();
    while kept.len() < limit {
        let added_by = |placements: &Vec<Vec<BeatIndex>>| {
            let (mut found, mut misplaced, mut tracks_found_on) = (0, 0, 0);
            for ((beats, track), already) in placements.iter().zip(tracks).zip(&placed) {
                let fresh: HashSet<&BeatIndex> = beats.iter().filter(|beat| !already.contains(beat)).collect();
                let found_here = fresh.iter().filter(|beat| track.cues.contains(beat)).count();
                found += found_here;
                misplaced += fresh.len() - found_here;
                tracks_found_on += usize::from(found_here > 0);
            }
            (found, misplaced, tracks_found_on)
        };
        let f1_with = |found: usize, misplaced: usize| {
            2.0 * (found_so_far + found) as f64 / (placed_so_far + found + misplaced + cue_count).max(1) as f64
        };
        let best = candidates
            .iter()
            .map(|(rule, placements)| (rule, placements, added_by(placements)))
            .filter(|(_, _, (_, _, tracks_found_on))| *tracks_found_on >= least_tracks.max(1))
            .max_by(|a, b| f1_with(a.2 .0, a.2 .1).total_cmp(&f1_with(b.2 .0, b.2 .1)));
        let Some((rule, placements, (found, misplaced, _))) = best else { break };
        if f1_with(found, misplaced) <= f1_with(0, 0) {
            break;
        }
        for (already, beats) in placed.iter_mut().zip(placements) {
            already.extend(beats);
        }
        found_so_far += found;
        placed_so_far += found + misplaced;
        kept.push(LearntRule { rule: *rule, cues_found: found, cues_misplaced: misplaced });
    }
    kept
}

/// What comes just before a section. A section after one of its own kind is that kind phrased in two.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Preceding {
    TrackStart,
    Section(SectionKind),
}

/// A sort of section start. A field left `None` takes in every value, so a start can be as broad
/// as "the start of any drop".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SectionStart {
    pub kind: Option<SectionKind>,
    pub after: Option<Preceding>,
    /// See `stands_out`.
    pub stands_out: Option<bool>,
}

impl SectionStart {
    /// This start, then ever broader ones that take it in.
    fn broadening(self) -> Vec<Self> {
        let unmarked = Self { stands_out: None, ..self };
        let after_anything = Self { after: None, ..unmarked };
        let mut chain = vec![self, unmarked, after_anything, Self { kind: None, ..after_anything }];
        chain.dedup();
        chain
    }
}

impl std::fmt::Display for SectionStart {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(f, "{}", self.kind.map_or("section", SectionKind::name))?;
        match self.after {
            Some(Preceding::TrackStart) => write!(f, " opening the track")?,
            Some(Preceding::Section(kind)) => write!(f, " after {}", kind.name())?,
            None => {}
        }
        let carries_on = self.after.is_some_and(|after| after == self.kind.map_or(after, Preceding::Section));
        match (self.stands_out, carries_on) {
            (Some(true), true) => write!(f, ", after a long run"),
            (Some(false), true) => write!(f, ", after a short run"),
            (Some(true), false) => write!(f, ", a big change"),
            (Some(false), false) => write!(f, ", a small change"),
            (None, _) => Ok(()),
        }
    }
}

/// Each section's start, told as narrowly as it can be, with its beat.
fn section_starts(sections: &[Section]) -> Vec<(SectionStart, BeatIndex)> {
    let typical_change = typical_change(sections);
    sections
        .iter()
        .enumerate()
        .map(|(index, section)| {
            let after = match index {
                0 => Preceding::TrackStart,
                _ => Preceding::Section(sections[index - 1].kind),
            };
            let start = SectionStart {
                kind: Some(section.kind),
                after: Some(after),
                stands_out: Some(stands_out(sections, index, typical_change)),
            };
            (start, section.first_beat)
        })
        .collect()
}

/// A section that carries on the kind before it stands out once a long run of the kind has played,
/// when a DJ who cues sparingly will want a new cue; any other stands out where the music changes
/// more than at the track's middle section start.
fn stands_out(sections: &[Section], index: usize, typical_change: StandardDeviations) -> bool {
    let section = &sections[index];
    let run_start = sections[..index].iter().rev().take_while(|before| before.kind == section.kind).last();
    match run_start {
        Some(run_start) => section.first_beat - run_start.first_beat >= LONG_RUN_BARS * BEATS_PER_BAR as usize,
        None => section.change > typical_change,
    }
}

fn typical_change(sections: &[Section]) -> StandardDeviations {
    let mut changes: Vec<StandardDeviations> = sections.iter().map(|section| section.change).collect();
    changes.sort_by(f64::total_cmp);
    changes.get(changes.len() / 2).copied().unwrap_or(0.0)
}

/// How often the DJ cued a sort of section start in training, and so how likely they are to cue
/// it on a new track.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LearntStart {
    pub start: SectionStart,
    pub cued: usize,
    pub seen: usize,
    pub likelihood: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryCueStyle {
    /// Most likely first.
    pub starts: Vec<LearntStart>,
    /// How likely the DJ must be to cue a start for the style to cue it.
    pub cue_line: f64,
    /// The DJ seldom puts cues closer together than this.
    pub closest_cues: Beats,
}

impl MemoryCueStyle {
    /// Each start's likelihood is its own tally with the likelihood of the broader start it
    /// belongs to counted in as `BROADER_START_WEIGHT` sightings, so a start seen on few tracks
    /// leans on what is known of its sort. The line is wherever the style best matches the DJ's
    /// own cues.
    pub fn learn(tracks: &[CuedTrack]) -> Self {
        let mut tallies: HashMap<SectionStart, (usize, usize)> = HashMap::new();
        for track in tracks {
            for (start, beat) in section_starts(&track.sections) {
                for broader in start.broadening() {
                    let (cued, seen) = tallies.entry(broader).or_default();
                    *cued += usize::from(track.cues.contains(&beat));
                    *seen += 1;
                }
            }
        }
        let likelihood_of = |start: SectionStart| {
            start.broadening().iter().rev().fold(0.0, |broader_likelihood, broader| {
                let (cued, seen) = tallies.get(broader).copied().unwrap_or_default();
                (cued as f64 + BROADER_START_WEIGHT * broader_likelihood) / (seen as f64 + BROADER_START_WEIGHT)
            })
        };
        let mut starts: Vec<LearntStart> = tallies
            .iter()
            .map(|(&start, &(cued, seen))| LearntStart { start, cued, seen, likelihood: likelihood_of(start) })
            .collect();
        starts.sort_by(|a, b| b.likelihood.total_cmp(&a.likelihood).then(b.seen.cmp(&a.seen)));
        let mut style = Self { starts, cue_line: 0.0, closest_cues: closest_cues(tracks) };
        style.cue_line = CUE_LINES
            .into_iter()
            .max_by(|&a, &b| style.agreement_at(a, tracks).total_cmp(&style.agreement_at(b, tracks)))
            .unwrap_or_default();
        style
    }

    /// The starts the DJ is likely enough to cue, most likely first, skipping any closer than they
    /// would put cues to one already placed, at most `limit` of them.
    pub fn place(&self, sections: &[Section], limit: usize) -> Vec<BeatIndex> {
        let learnt: HashMap<SectionStart, f64> =
            self.starts.iter().map(|learnt| (learnt.start, learnt.likelihood)).collect();
        let likelihood =
            |start: SectionStart| start.broadening().iter().find_map(|broader| learnt.get(broader).copied());
        let mut likely: Vec<(f64, BeatIndex)> = section_starts(sections)
            .into_iter()
            .filter_map(|(start, beat)| Some((likelihood(start)?, beat)))
            .filter(|&(likelihood, _)| likelihood >= self.cue_line)
            .collect();
        likely.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let mut placed: Vec<BeatIndex> = Vec::new();
        for (_, beat) in likely {
            if placed.len() < limit && placed.iter().all(|&other| other.abs_diff(beat) >= self.closest_cues) {
                placed.push(beat);
            }
        }
        placed.sort_unstable();
        placed
    }

    /// F1 of the cues placed at `cue_line` against the DJ's.
    fn agreement_at(&self, cue_line: f64, tracks: &[CuedTrack]) -> f64 {
        let at_line = Self { cue_line, ..self.clone() };
        let (mut found, mut placed, mut theirs) = (0, 0, 0);
        for track in tracks {
            let beats = at_line.place(&track.sections, MEMORY_CUE_LIMIT);
            found += beats.iter().filter(|beat| track.cues.contains(beat)).count();
            placed += beats.len();
            theirs += track.cues.len();
        }
        2.0 * found as f64 / (placed + theirs).max(1) as f64
    }
}

/// The gap between neighbouring cues that only `SELDOM` of the DJ's gaps fall short of.
fn closest_cues(tracks: &[CuedTrack]) -> Beats {
    let mut gaps: Vec<Beats> = tracks
        .iter()
        .flat_map(|track| {
            let mut cues: Vec<BeatIndex> = track.cues.iter().copied().collect();
            cues.sort_unstable();
            cues.windows(2).map(|pair| pair[1] - pair[0]).collect::<Vec<Beats>>()
        })
        .collect();
    gaps.sort_unstable();
    gaps.get((gaps.len() as f64 * SELDOM) as usize).copied().unwrap_or(MIN_GAP_BEATS).max(MIN_GAP_BEATS)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotCueStyle {
    pub pads: Vec<(HotCueSlot, LearntRule)>,
}

impl HotCueStyle {
    /// `tracks_by_pad` holds, for each pad, every training track with only that pad's cue.
    pub fn learn(tracks_by_pad: &[(HotCueSlot, Vec<CuedTrack>)], learning: &Learning) -> Self {
        let pads = tracks_by_pad
            .iter()
            .filter_map(|(slot, tracks)| {
                let learnt = learn_rules(tracks, learning, 1, CueRule::gives_one_cue).into_iter().next()?;
                Some((*slot, learnt))
            })
            .collect();
        Self { pads }
    }

    /// A beat for each pad whose rule finds one, leaving a pad empty when an earlier pad holds a
    /// cue too near it.
    pub fn place(&self, sections: &[Section], beat_count: usize) -> Vec<(HotCueSlot, BeatIndex)> {
        let mut placed: Vec<(HotCueSlot, BeatIndex)> = Vec::new();
        for (slot, learnt) in &self.pads {
            let Some(beat) = learnt.rule.place(sections, beat_count).first().copied() else { continue };
            if placed.iter().all(|&(_, other)| other.abs_diff(beat) >= MIN_GAP_BEATS) {
                placed.push((*slot, beat));
            }
        }
        placed
    }
}

/// A cued track as a style learns from it: its sections, how many beats its grid has, and each
/// cue's pad (`None` for a memory cue) and beat.
pub struct TrainingTrack {
    pub sections: Vec<Section>,
    pub beat_count: usize,
    pub cues: Vec<(Option<HotCueSlot>, BeatIndex)>,
}

impl TrainingTrack {
    fn cued(&self, cues: HashSet<BeatIndex>) -> CuedTrack {
        CuedTrack { sections: self.sections.clone(), beat_count: self.beat_count, cues }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "cues")]
pub enum CueStyle {
    Memory(MemoryCueStyle),
    Hot(HotCueStyle),
}

impl CueStyle {
    /// A style for memory cues, or for hot cues, learnt from the tracks that have cues of that sort.
    pub fn learn(tracks: &[TrainingTrack], hot: bool, learning: &Learning) -> Self {
        if !hot {
            let memory: Vec<CuedTrack> = tracks
                .iter()
                .map(|track| track.cued(track.cues.iter().filter(|(pad, _)| pad.is_none()).map(|&(_, b)| b).collect()))
                .filter(|cued| !cued.cues.is_empty())
                .collect();
            return Self::Memory(MemoryCueStyle::learn(&memory));
        }
        let pads: BTreeSet<HotCueSlot> =
            tracks.iter().flat_map(|track| track.cues.iter().filter_map(|&(pad, _)| pad)).collect();
        let by_pad: Vec<(HotCueSlot, Vec<CuedTrack>)> = pads
            .into_iter()
            .map(|pad| {
                let cued = tracks
                    .iter()
                    .filter_map(|track| {
                        let beat = track.cues.iter().find(|(p, _)| *p == Some(pad)).map(|&(_, beat)| beat)?;
                        Some(track.cued(HashSet::from([beat])))
                    })
                    .collect();
                (pad, cued)
            })
            .collect();
        Self::Hot(HotCueStyle::learn(&by_pad, learning))
    }

    /// The cues the style places on a track, each with its pad (`None` for a memory cue).
    pub fn place(&self, sections: &[Section], beat_count: usize) -> Vec<(Option<HotCueSlot>, BeatIndex)> {
        match self {
            Self::Memory(style) => {
                style.place(sections, MEMORY_CUE_LIMIT).into_iter().map(|beat| (None, beat)).collect()
            }
            Self::Hot(style) => {
                style.place(sections, beat_count).into_iter().map(|(pad, beat)| (Some(pad), beat)).collect()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn section(first_beat: BeatIndex, kind: SectionKind) -> Section {
        Section { first_beat, beats: 64, kind, relative_energy: 0.5, change: 0.0 }
    }

    /// Intro, build, drop, breakdown, build, drop, outro, with the drops `drop_at` and `second_drop_at`.
    fn track(drop_at: BeatIndex, second_drop_at: BeatIndex) -> Vec<Section> {
        vec![
            section(0, SectionKind::Intro),
            section(drop_at - 32, SectionKind::Build),
            section(drop_at, SectionKind::Drop),
            section(drop_at + 128, SectionKind::Breakdown),
            section(second_drop_at - 32, SectionKind::Build),
            section(second_drop_at, SectionKind::Drop),
            section(second_drop_at + 128, SectionKind::Outro),
        ]
    }

    /// A DJ who cues the top, each drop and the breakdown, but never a build or the outro.
    fn cued(sections: Vec<Section>) -> CuedTrack {
        let cues = sections
            .iter()
            .filter(|s| s.first_beat == 0 || matches!(s.kind, SectionKind::Drop | SectionKind::Breakdown))
            .map(|s| s.first_beat)
            .collect();
        CuedTrack { sections, beat_count: 1000, cues }
    }

    #[test]
    fn rules_place_cues_relative_to_their_sections() {
        let sections = track(128, 448);
        let rule = |kind, which, bars_from_start| CueRule {
            kind,
            counting: Counting::EverySection,
            which,
            bars_from_start,
            then_every: None,
        };
        assert_eq!(rule(Some(SectionKind::Drop), Which::Every, 0).place(&sections, 1000), [128, 448]);
        assert_eq!(rule(Some(SectionKind::Drop), Which::Nth(2), -16).place(&sections, 1000), [384]);
        assert_eq!(rule(Some(SectionKind::Build), Which::Last, 0).place(&sections, 1000), [416]);
        assert_eq!(rule(None, Which::Nth(1), -4).place(&sections, 1000), Vec::<BeatIndex>::new());
        assert_eq!(rule(Some(SectionKind::Outro), Which::Every, 32).place(&sections, 600), Vec::<BeatIndex>::new());
        let through_drops = CueRule { then_every: Some(8), ..rule(Some(SectionKind::Drop), Which::Every, 0) };
        assert_eq!(through_drops.place(&sections, 1000), [128, 160, 448, 480]);
    }

    #[test]
    fn a_learnt_memory_style_finds_the_djs_cues_on_a_new_track() {
        let training: Vec<CuedTrack> =
            [(128, 448), (192, 512), (64, 384), (256, 640)].into_iter().map(|(a, b)| cued(track(a, b))).collect();
        let style = MemoryCueStyle::learn(&training);

        assert_eq!(style.place(&track(160, 544), 10), [0, 160, 288, 544]);
    }

    #[test]
    fn over_the_limit_the_likeliest_cues_are_kept() {
        let training: Vec<CuedTrack> =
            [(128, 448), (192, 512), (64, 384), (256, 640)].into_iter().map(|(a, b)| cued(track(a, b))).collect();
        let style = MemoryCueStyle::learn(&training);

        assert_eq!(style.place(&track(160, 544), 2), [160, 544]);
    }

    #[test]
    fn a_section_carrying_on_a_long_run_of_its_kind_stands_out() {
        let sections = vec![
            section(0, SectionKind::Intro),
            section(64, SectionKind::Drop),
            section(128, SectionKind::Drop),
            section(192, SectionKind::Drop),
        ];
        let typical_change = typical_change(&sections);
        assert!(!stands_out(&sections, 2, typical_change));
        assert!(stands_out(&sections, 3, typical_change));
    }

    #[test]
    fn cues_are_kept_as_far_apart_as_the_dj_keeps_them() {
        let sections = |second_start| vec![section(0, SectionKind::Intro), section(second_start, SectionKind::Intro)];
        let training: Vec<CuedTrack> = [32, 64, 96]
            .into_iter()
            .map(|second| CuedTrack { sections: sections(second), beat_count: 1000, cues: HashSet::from([0, second]) })
            .collect();
        let style = MemoryCueStyle::learn(&training);

        assert_eq!(style.closest_cues, 32);
        assert_eq!(style.place(&sections(16), 10), [0]);
        assert_eq!(style.place(&sections(32), 10), [0, 32]);
    }

    #[test]
    fn hot_cue_pads_each_learn_one_place() {
        let pad_tracks = |slot: HotCueSlot, pick: fn(&[Section]) -> BeatIndex| {
            let tracks = [(128, 448), (192, 512), (64, 384)]
                .into_iter()
                .map(|(a, b)| {
                    let sections = track(a, b);
                    let cues = HashSet::from([pick(&sections)]);
                    CuedTrack { sections, beat_count: 1000, cues }
                })
                .collect();
            (slot, tracks)
        };
        let style = HotCueStyle::learn(
            &[pad_tracks(1, |_| 0), pad_tracks(2, |s| s[2].first_beat), pad_tracks(3, |s| s[5].first_beat - 32)],
            &Learning::default(),
        );
        assert_eq!(style.place(&track(160, 544), 1000), [(1, 0), (2, 160), (3, 512)]);
    }

    #[test]
    fn a_style_learns_from_the_cues_of_its_sort_and_survives_a_round_trip() {
        let training: Vec<TrainingTrack> = [(128, 448), (192, 512), (64, 384)]
            .into_iter()
            .map(|(a, b)| {
                let sections = track(a, b);
                let cues = vec![(None, a), (None, b), (Some(1), 0), (Some(3), a)];
                TrainingTrack { sections, beat_count: 1000, cues }
            })
            .collect();
        let memory = CueStyle::learn(&training, false, &Learning::default());
        let hot = CueStyle::learn(&training, true, &Learning::default());
        assert_eq!(memory.place(&track(160, 544), 1000), [(None, 160), (None, 544)]);
        assert_eq!(hot.place(&track(160, 544), 1000), [(Some(1), 0), (Some(3), 160)]);
        let json = serde_json::to_string(&hot).unwrap();
        assert_eq!(serde_json::from_str::<CueStyle>(&json).unwrap(), hot);
    }

    #[test]
    fn counting_run_starts_takes_a_drop_phrased_as_two_sections_once() {
        let sections = vec![
            section(0, SectionKind::Intro),
            section(64, SectionKind::Drop),
            section(128, SectionKind::Drop),
            section(192, SectionKind::Breakdown),
            section(256, SectionKind::Drop),
        ];
        let second_drop = |counting| CueRule {
            kind: Some(SectionKind::Drop),
            counting,
            which: Which::Nth(2),
            bars_from_start: 0,
            then_every: None,
        };
        assert_eq!(second_drop(Counting::EverySection).place(&sections, 1000), [128]);
        assert_eq!(second_drop(Counting::RunStarts).place(&sections, 1000), [256]);
        let every_change = CueRule {
            kind: None,
            counting: Counting::RunStarts,
            which: Which::Every,
            bars_from_start: 0,
            then_every: None,
        };
        assert_eq!(every_change.place(&sections, 1000), [0, 64, 192, 256]);
    }
}
