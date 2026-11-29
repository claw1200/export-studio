# Phrase tuning

How we make the phrase (section) analysis in [`src/structure.rs`](src/structure.rs) agree with
phrasing set by hand, and what we have learnt doing it.

## The benchmark

The tracks in the rekordbox playlist **"phrase examples"** have been phrased by hand in the deck's
phrase editor (a developer option). Those phrases are the answer key. The benchmark is
[`examples/phrase_score.rs`](examples/phrase_score.rs):

```sh
cd native
cargo run --release -p es-analyse --example phrase_score            # scores
cargo run --release -p es-analyse --example phrase_score -- alarm   # one track's phrases beside ours
cargo run --release -p es-analyse --example phrase_score -- --search  # look for a better tuning
cargo run --release -p es-analyse --example phrase_score -- --on-your-starts  # label the hand-set phrases
```

`--on-your-starts` labels the hand-set phrases themselves, so labelling can be judged apart from
where the starts are placed.

`--search` measures each track once, then tries each setting in
[`examples/tunings/mod.rs`](examples/tunings/mod.rs) in turn, keeping whichever raises the tuning
tracks' exact start F1 less their worst label group's error, until none does. A run takes a few
seconds per setting. Check what it finds against the held-out tracks before keeping it: with
around 50 tracks it will happily fit their quirks.

For each track it decodes the audio, finds our sections on the track's own beatgrid, and compares
them with that track's hand-set phrases. A track is only ever compared with itself; nothing is
learnt from the other tracks. It reads a snapshot of the library and changes nothing.

### Held-out tracks

A fixed quarter of the tracks (chosen by a hash of the track id) are held out. The script shows
only their totals; tuning decisions are made on the other three quarters. If a change lifts the
tuning set but not the held-out set, it is fitting these particular tracks rather than phrasing in
general, and is not kept.

### What is measured

| Measure | Meaning |
|---|---|
| **start F1, exact** | Phrase starts we place on exactly the hand-set beat, as F1 against the hand-set starts (mean per track). **The main target.** |
| start F1, within a bar | The same, allowing a bar of slack. The gap to exact is how much is near misses. |
| label agreement | Share of beats whose label matches. |
| label error by group | For each hand-set label, the share of its beats we call something else, with **build and breakdown counted as one group**: UP vs DOWN is often a matter of taste. |
| starts found by sort | Hand-set starts found, split into the first phrase, changes of kind, and splits within one kind (two 8-bar intros rather than one 16-bar intro). |
| extra starts | Our starts with no hand-set start within a bar. Keeps us from simply placing more starts. |
| phrase lengths | How long hand-set and our phrases are, in bars. |

### Targets

- start F1, exact: **above 0.85**
- label error, every group: **under 15%**

## How the hand-set phrasing is done

- One mood (high), so the labels are INTRO, UP, DOWN, CHORUS, OUTRO; the score reads them as
  intro, build, breakdown, drop, outro.
- A new phrase starts where an element changes, even if the section stays the same kind, so two
  8-bar intros next to each other are not the same as one 16-bar intro.
- The style is the same across genres; the algorithm is genre-agnostic and uses no genre tags.
- UP vs DOWN is often a toss-up, so the score does not hold that confusion against us.

## How the algorithm works

1. **Per-beat features.** Each beat gets a profile of the bar starting on it, in four groups:
   timbre (12 band energies), harmony (chroma), rhythm (kick and hat onsets) and loudness.
2. **Novelty, per group.** For each group on its own, and for each beat, a checkerboard (Foote)
   comparison of the bars counted back from the beat with the bars counted on from it, at widths
   of 1, 2, 4 and 8 bars, each standardised and summed. The groups' novelties are then summed by
   weight. Measuring groups apart matters: an element coming in shows in its own group, but is
   diluted when every feature is compared together.
3. **Choosing the starts.** Starts fall on the grid's downbeats. Dynamic programming picks the set
   of starts that earns the most novelty, less a threshold per start and a cost per phrase length
   (8 and 16 bars free; other multiples of 4 bars, and 32, cost a little; over 32 bars or not a
   multiple of 4 bars cost more). Each length is counted from the start before it. Each track
   also has a 4-bar phrase lattice: all four phases are tried, starts off the lattice cost extra,
   and the phase that earns most is kept.
4. **Labelling.** Loudness between the 10th and 95th percentiles stands for energy.
   - **Drops** are sections above `drop_energy` (0.75), unless they are drums alone: a kick that
     outweighs the mids, as in DJ-friendly intros and outros. A drop's bass masks its kick and
     its lead fills the mids.
   - **Intro:** the first section, and the sections before the first drop that end within 16
     bars; up to 32 bars while they keep `intro_energy` (a breakdown is where the beat drops out).
   - **Outro:** every section after the last drop.
   - **Build:** a section leading into a drop. **Breakdown:** the rest.

## Baseline (first run on the hand-set phrases)

| | tuning (50) | held out (14) |
|---|---|---|
| start F1, exact | 0.697 | 0.747 |
| start F1, within a bar | 0.750 | 0.768 |
| label error: intro / build+breakdown / drop / outro | 19.5 / 38.5 / 8.5 / 58.1% | 27.7 / 35.5 / 2.2 / 71.9% |
| phrases per track, hand-set vs ours | 12.0 vs 9.0 | 13.1 vs 10.1 |

What the baseline showed:

- **We miss starts more than we misplace them.** A bar of slack lifts F1 by only 0.05. We find
  about two thirds of changes of kind and under half of same-kind splits, while only about one
  in ten of our starts is extra.
- **The hand-set phrasing is very regular.** 720 of 721 starts are on a downbeat, 94% are on a
  4-bar lattice counted from the second phrase, and 79% on an 8-bar lattice. Phrases are 8 bars
  (230) or 16 bars (215), sometimes 32 (28) or 4 (36), and never 48 or 64; ours ran to 48 and 64.
- **Loud outros read as drops** (58% of outro beats).

## Log

Each entry: the change, then start F1 exact and label errors on the tuning and held-out sets.

### 1. Finer novelty, a phrase lattice, novelty per feature group

| | tuning | held out |
|---|---|---|
| start F1, exact | 0.697 → **0.851** | 0.747 → **0.860** |
| label error: intro / build+breakdown / drop / outro | 26.0 / 27.6 / 3.7 / 38.5% | 28.8 / 28.6 / 0.0 / 62.4% |
| phrases per track, hand-set vs ours | 12.0 vs 12.9 | 13.1 vs 14.4 |

Found, tuning set: kind changes 66% → 86%, same-kind splits 46% → 78%.

- **The novelty widths were too wide.** Measured as how well novelty ranks hand-set starts above
  other downbeats (AUC), same-kind splits rose from 0.71 with widths of 4 and 8 bars to 0.88 with
  1, 2 and 4, and kind changes from 0.90 to 0.94. Widths 1, 2, 4 and 8 together did best in the
  full score.
- **The start chooser could only take local peaks of novelty**, and dropped everything after its
  best-scoring start. It now considers every downbeat and always runs to the end of the track.
- **Length costs now match the hand-set lengths:** 8 and 16 bars free, 32 bars no longer free,
  20 and 28 bars treated like 12 and 24 rather than like 7.
- **A 4-bar phrase lattice per track** keeps a fill bar's novelty, which often peaks a bar before
  the section, from pulling every later start a bar early.
- **Novelty per feature group** (rather than one distance over every feature) lifted exact F1
  from 0.810 to 0.832 before the final settings.
- Tried and dropped: a 48-value bar-pattern feature (per-beat band energies within the bar), and
  combining group novelties by maximum or p-norms instead of a sum.

What is left:
- Most remaining misses and extra starts are the same question: whether a 16-bar section,
  usually a drop, splits into 8 + 8. Novelty answers it only weakly (AUC about 0.75 at those
  midpoints).
- A few tracks have irregular phrasing (Overmono "If We Ever") or a pickup the lattice phase gets
  wrong ("Nonplus", every start 2 bars off).

### 2. Labels: a stricter drop, drums alone, and an intro by length and energy

| | tuning | held out |
|---|---|---|
| start F1, exact | 0.851 | 0.860 |
| label error: intro / build+breakdown / drop / outro | 26.0 / 27.6 / 3.7 / 38.5% → **13.5 / 13.5 / 11.7 / 11.3%** | 28.8 / 28.6 / 0.0 / 62.4% → 21.9 / 16.1 / 5.4 / 14.8% |
| the same on the hand-set starts | 11.5 / 12.7 / 10.1 / 3.2% | 19.2 / 18.4 / 6.0 / 9.9% |

- **Labelling, not placement, was the problem:** on the hand-set starts the label errors were
  nearly as bad as on ours.
- **Drops were called too readily.** Within a track, loudness ranks drops above everything else
  well (AUC 0.96); the line was simply too low. Raised from 0.6 to 0.75.
- **Loud intros and outros** have drums without the rest: their kick stands about 1.4 standard
  deviations above the track's, their 270 Hz – 4.6 kHz bands about 0.6 below. Drops are the
  reverse. Excluding drums-alone sections from drops took outro error from 37% to 3% on the
  hand-set starts.
- **Where the intro ends** was the hardest call. The hand-set intros are almost always 1 to 3
  sections, 8 to 32 bars in all, followed by breakdowns and builds. Calling everything before
  the build intro (as before) or cutting at a fixed length swapped intro errors for breakdown
  errors; sure intro up to 16 bars, then up to 32 bars while the energy holds, balances them.
- Tried and dropped: blending mid-band energy into the drop energy, or gating energy by it (fixed
  outros but broke techno drops, which have few mids); a per-track drop line by Otsu's split
  (worse); similarity to the track's main drop (no better than loudness alone).

What is left:
- The held-out tracks miss the label target on intros (21.9%) and builds/breakdowns (16.1%).
  Several of them open with two 16-bar intros, the case the intro rule finds hardest; there are
  only about 20 such sections across all the tracks, too few to tune a finer rule on safely.
- Up vs down (build vs breakdown) is not scored; ours agree with yours about 55% of the time.
