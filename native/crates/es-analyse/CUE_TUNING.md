# Cue tuning

How we make auto cue in [`src/cue_style.rs`](src/cue_style.rs) place memory cues where the DJ
would, and what we have learnt doing it. Sections come from [phrase tuning](PHRASE_TUNING.md).

## The benchmark

The tracks of the app's **cue palette** carry memory cues the DJ placed by hand. The benchmark is
[`examples/cue_score.rs`](examples/cue_score.rs):

```sh
cd native
cargo run --release -p es-analyse --example cue_score                 # scores
cargo run --release -p es-analyse --example cue_score -- --style      # the style learnt from every track
cargo run --release -p es-analyse --example cue_score -- london       # one track's cues, theirs and ours
cargo run --release -p es-analyse --example cue_score -- --playlist "phrase examples"
```

A hand-placed cue counts on its nearest beat when it is within a quarter of a beat of it, so a
cue set before the grid was nudged still counts.

| Measure | Meaning |
|---|---|
| **your cues found** | Share of the DJ's cues we place on exactly their beat. |
| **ours where you had none** | Share of our cues on a beat the DJ left alone. |
| within a bar | Share of ours within a bar of one of theirs; the gap to exact is near misses. |

Both are pooled over every cue, not averaged per track. **Cross-validated** is the honest
score: each fifth of the tracks is cued by a style learnt from the other four fifths.
**In-sample** learns from every track and places on them; it shows how much the style can hold.

### Targets

- your cues found: above 85%
- ours where you had none: under 15%

The targets are a guide. The style is learnt from each DJ's own palette, so nothing here may be
fitted to one DJ's habits.

## What a DJ's cues look like (one palette, 53 tracks, about 410 cues)

- 92% sit exactly on a section start. Most of the rest are 8 bars into a 16-bar drop.
- No sort of start is cued reliably by its kind alone: the opening intro about 94%, a drop after
  the intro 85%, a drop after a build 77%, a drop carrying on a drop 30%, a build after a
  breakdown under 20%.
- Spacing matters. A drop that carries on another is cued about 17 times in 24 once 32 bars of
  drop have played, against 10 in 71 after 16 bars. The DJ seldom puts cues under 8 bars apart.
- The DJ's own words: a repeated section is cued when the music changes a lot, the sections are
  longer than 8 bars and differ in length, and there are cues to spare. On long tracks the
  spread across the track comes before every small change.

## How the style works

1. **Section starts by sort.** Each start is told by its kind, what precedes it (the track's
   start or a kind of section), and whether it stands out: for a section carrying on a run of its
   kind, whether 32 bars of the kind have played; for any other, whether the music changes more
   there than at the track's middle section start.
2. **Likelihood.** How often the DJ cued each sort of start, with the broader sort it belongs to
   counted in as 4 sightings, so a sort seen on few tracks leans on its broader sort.
3. **The line.** The style cues sorts at or above the likelihood that best matches the DJ's own
   cues in training (F1), and learns the closest the DJ puts cues (the 5th percentile of the
   gaps between their neighbouring cues).
4. **Placing.** Likeliest starts first, skipping any closer than that to a cue already placed,
   up to 10 cues.

## Log

| | found | extra |
|---|---|---|
| Greedy F1 rules (cross-validated) | 73.7% | 42.5% |
| Section starts by sort, with "a big change" | 75.6% | 29.3% |
| and "after a long run" for a section carrying on its kind | **80.1%** | **29.6%** |

Tried and dropped:
- Conditions on the greedy rules (what precedes, a big change): the greedy search still took
  "every change of kind" first, which mixes sorts cued 90% and 18% of the time.
- Learning rules most-reliable-first: fewer extras, but far fewer found.
- Both sections over 8 bars, or of different lengths, as the mark on a repeated section; the
  previous run's length as the mark at a change of kind; requiring a big change and a long run
  together.
- Cues 8, 16 or 32 bars into a section; a tighter cue budget per track. Each traded cues found
  for extras one for one.

What is left:
- A per-start logistic model over every measure (kind, neighbours, energy and novelty per
  feature group, spacing since the last cue) reached about 81% / 29% cross-validated, and about
  82% / 24% even on the DJ's hand-set phrases. So 85% / 15% needs a signal we don't measure yet,
  such as what comes in at a start (a vocal, a lead, a bassline switch).
