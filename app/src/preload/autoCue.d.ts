export type CueSort = 'memory' | 'hot'

export interface AutoCueRequest {
  /** The tracks to place cues on. */
  trackIds: string[]
  /** The tracks whose cues the style is learnt from. */
  paletteIds: string[]
  sort: CueSort
}

export type SectionKind = 'intro' | 'build' | 'drop' | 'breakdown' | 'outro'

export interface CueRule {
  /** Null counts sections of every kind. */
  kind: SectionKind | null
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

/** A style as the native learner writes it: rules for memory cues, or one rule per hot cue pad. */
export type CueStyle = { cues: 'memory'; rules: LearntRule[] } | { cues: 'hot'; pads: [number, LearntRule][] }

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
