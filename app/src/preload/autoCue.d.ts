export type CueSort = 'memory' | 'hot'

export interface AutoCueRequest {
  /** The tracks to place cues on. */
  trackIds: string[]
  /** The tracks whose cues the style is learnt from. */
  paletteIds: string[]
  sort: CueSort
}

import type { SectionKind } from './analysis'

export type { SectionKind }

export interface CueRule {
  /** Null counts sections of every kind. */
  kind: SectionKind | null
  /** Every phrase of the kind, or only those starting a run of it: a drop phrased in two counts once. */
  counting: 'everySection' | 'runStarts'
  which: { nth: number } | 'last' | 'every'
  barsFromStart: number
  /** Cue again this many bars on, and on, until the section ends. */
  thenEvery: number | null
}

export interface LearntRule {
  rule: CueRule
  cuesFound: number
  cuesMisplaced: number
}

/** What comes just before a section; a section after its own kind carries a run of that kind on. */
export type Preceding = 'trackStart' | { section: SectionKind }

/** A sort of section start. Null takes in every value. */
export interface SectionStart {
  kind: SectionKind | null
  after: Preceding | null
  /** Carrying a run on: whether a long run has played. Otherwise: whether the music changes more than usual. */
  standsOut: boolean | null
}

export interface LearntStart {
  start: SectionStart
  cued: number
  seen: number
  likelihood: number
}

export interface MemoryCueStyle {
  /** Most likely first. */
  starts: LearntStart[]
  /** How likely the DJ must be to cue a start for the style to cue it. */
  cueLine: number
  closestCues: number
}

/** A style as the native learner writes it: section starts for memory cues, or one rule per hot cue pad. */
export type CueStyle = ({ cues: 'memory' } & MemoryCueStyle) | { cues: 'hot'; pads: [number, LearntRule][] }

export interface AutoCueFinished {
  id: string
  /** The track's cues after the automatic ones were written. */
  cues?: unknown[]
  /** Left alone because it already has the DJ's own cues of this sort. */
  skipped?: boolean
  error?: string
}

export interface AutoCueProgress {
  /** Still learning the style, before any track is cued. */
  learning: boolean
  total: number
  done: number
  skipped: number
  failed: number
  finished?: AutoCueFinished
  /** Set once, when learning fails and nothing is cued. */
  error?: string
}
