import type { CueRule, CueStyle } from '../../../preload/autoCue'
import { hotCueLetter } from './format'

const ORDINALS = ['first', 'second', 'third', 'fourth']

function sectionName(rule: CueRule): string {
  const kind = rule.kind ?? 'section'
  if (rule.which === 'every') return `every ${kind}`
  if (rule.which === 'last') return `the last ${kind}`
  return `the ${ORDINALS[rule.which.nth - 1] ?? `#${rule.which.nth}`} ${kind}`
}

const bars = (count: number): string => `${count} ${count === 1 ? 'bar' : 'bars'}`

/** A rule in words, such as "16 bars before the first drop". */
export function describeRule(rule: CueRule): string {
  const sections = sectionName(rule)
  const offset = rule.barsFromStart
  const place =
    offset === 0
      ? `At the start of ${sections}`
      : offset < 0
        ? `${bars(-offset)} before ${sections}`
        : `${bars(offset)} into ${sections}`
  const through = rule.which === 'every' ? 'each' : 'it'
  return rule.thenEvery ? `${place}, then every ${bars(rule.thenEvery)} through ${through}` : place
}

export interface StyleRow {
  label: string
  cuesFound: number
  cuesMisplaced: number
}

/** A learnt style as lines to read, each pad named for hot cues. */
export function styleRows(style: CueStyle): StyleRow[] {
  if (style.cues === 'memory') {
    return style.rules.map(({ rule, cuesFound, cuesMisplaced }) => ({
      label: describeRule(rule),
      cuesFound,
      cuesMisplaced
    }))
  }
  return style.pads.map(([slot, { rule, cuesFound, cuesMisplaced }]) => ({
    label: `Pad ${hotCueLetter(slot)}: ${describeRule(rule)}`,
    cuesFound,
    cuesMisplaced
  }))
}
