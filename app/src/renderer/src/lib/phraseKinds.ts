import type { SectionKind } from '../../../preload/analysis'

/** Our section kinds under the names rekordbox gives their phrases in a high-mood track. */
export const PHRASE_KINDS: readonly { kind: SectionKind; name: string; meaning: string }[] = [
  { kind: 'intro', name: 'INTRO', meaning: 'Intro' },
  { kind: 'build', name: 'UP', meaning: 'Build' },
  { kind: 'drop', name: 'CHORUS', meaning: 'Drop' },
  { kind: 'breakdown', name: 'DOWN', meaning: 'Breakdown' },
  { kind: 'outro', name: 'OUTRO', meaning: 'Outro' }
]

/** How the engine labels a phrase of each kind when it writes one. */
const WRITTEN_LABELS: Record<SectionKind, string> = {
  intro: 'INTRO 1',
  build: 'UP 1',
  drop: 'CHORUS 1',
  breakdown: 'DOWN',
  outro: 'OUTRO 1'
}

/** Mid- and low-mood names, read as the high-mood kinds they sit closest to. */
const OTHER_MOODS: Record<string, SectionKind> = { VERSE: 'build', BRIDGE: 'breakdown' }

export function writtenLabel(kind: SectionKind): string {
  return WRITTEN_LABELS[kind]
}

/** The kind of a phrase from its rekordbox label, such as `CHORUS 2`. */
export function kindOfLabel(label: string): SectionKind {
  const word = label.split(' ')[0]
  return PHRASE_KINDS.find((entry) => entry.name === word)?.kind ?? OTHER_MOODS[word] ?? 'intro'
}
