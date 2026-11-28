//! A DJ's way of placing cues, learnt from tracks they have cued and replayed on new ones.
//!
//! A style is a list of rules, each a number of bars from the start of some section: "on every
//! drop", "16 bars before the first drop", "on the second breakdown", "on every drop and every 16
//! bars through it", "wherever the kind of section changes". Rules are tied to sections rather
//! than to bar counts from the top, because no two tracks share a layout.
//!
//! Learning is greedy. Every rule that could be written is tried on every cued track; the rule that
//! most raises the F1 score of the kept rules' cues against the DJ's (balancing cues found against
//! cues put where the DJ had none) is kept, and the search repeats until no rule raises it. Memory
//! cues learn a set of rules. Hot cues learn one rule per pad, by the same search held to rules
//! that give a single cue.

use std::collections::{BTreeSet, HashSet};

use serde::{Deserialize, Serialize};

use crate::structure::{BeatIndex, Section, SectionKind};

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

impl LearntRule {
    /// The share of the cues it placed in training that the DJ had placed too.
    fn precision(&self) -> f64 {
        self.cues_found as f64 / (self.cues_found + self.cues_misplaced).max(1) as f64
    }
}

/// Where the rules put cues on one track, the most precise rules' first, skipping any too near a
/// cue already placed, at most `limit` of them.
fn place_all(rules: &[LearntRule], sections: &[Section], beat_count: usize, limit: usize) -> Vec<BeatIndex> {
    let mut by_precision: Vec<&LearntRule> = rules.iter().collect();
    by_precision.sort_by(|a, b| b.precision().total_cmp(&a.precision()));
    let mut placed: Vec<BeatIndex> = Vec::new();
    for beat in by_precision.iter().flat_map(|learnt| learnt.rule.place(sections, beat_count)) {
        if placed.len() < limit && placed.iter().all(|&other| other.abs_diff(beat) >= MIN_GAP_BEATS) {
            placed.push(beat);
        }
    }
    placed.sort_unstable();
    placed
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryCueStyle {
    pub rules: Vec<LearntRule>,
}

impl MemoryCueStyle {
    pub fn learn(tracks: &[CuedTrack], learning: &Learning) -> Self {
        Self { rules: learn_rules(tracks, learning, usize::MAX, |_| true) }
    }

    pub fn place(&self, sections: &[Section], beat_count: usize, limit: usize) -> Vec<BeatIndex> {
        place_all(&self.rules, sections, beat_count, limit)
    }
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
            return Self::Memory(MemoryCueStyle::learn(&memory, learning));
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
                style.place(sections, beat_count, MEMORY_CUE_LIMIT).into_iter().map(|beat| (None, beat)).collect()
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
        Section { first_beat, beats: 64, kind, relative_energy: 0.5 }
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

    /// A DJ who cues the top, every drop, and 16 bars before each drop.
    fn cued(sections: Vec<Section>) -> CuedTrack {
        let drops: Vec<BeatIndex> =
            sections.iter().filter(|s| s.kind == SectionKind::Drop).map(|s| s.first_beat).collect();
        let mut cues: HashSet<BeatIndex> = drops.iter().flat_map(|&drop| [drop, drop - 64]).collect();
        cues.insert(0);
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
        let style = MemoryCueStyle::learn(&training, &Learning::default());

        let new_track = track(160, 544);
        assert_eq!(style.place(&new_track, 1000, 10), [0, 96, 160, 480, 544]);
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
    fn cues_too_near_one_already_placed_are_left_out() {
        let sections = vec![section(0, SectionKind::Intro), section(2, SectionKind::Drop)];
        let every_start = CueRule {
            kind: None,
            counting: Counting::EverySection,
            which: Which::Every,
            bars_from_start: 0,
            then_every: None,
        };
        let learnt = LearntRule { rule: every_start, cues_found: 1, cues_misplaced: 0 };
        assert_eq!(place_all(&[learnt], &sections, 100, 10), [0]);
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

    #[test]
    fn over_the_limit_the_most_precise_rules_cues_are_kept() {
        let sections =
            vec![section(0, SectionKind::Intro), section(64, SectionKind::Drop), section(128, SectionKind::Outro)];
        let at = |kind| CueRule {
            kind: Some(kind),
            counting: Counting::EverySection,
            which: Which::Every,
            bars_from_start: 0,
            then_every: None,
        };
        let rules = [
            LearntRule { rule: at(SectionKind::Intro), cues_found: 1, cues_misplaced: 3 },
            LearntRule { rule: at(SectionKind::Outro), cues_found: 3, cues_misplaced: 1 },
        ];
        assert_eq!(place_all(&rules, &sections, 1000, 1), [128]);
    }
}
