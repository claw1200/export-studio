import type {
  CueRule,
  HotCueStyle,
  LearntRule,
  LearntStart,
  MemoryCueStyle,
  SectionKind,
  SectionStart
} from '../../../preload/autoCue'
import { BEATS_PER_BAR } from './beat'
import { hotCueLetter } from './format'

const ORDINALS = ['first', 'second', 'third', 'fourth']

/** A run of phrases of one kind reads as a section, so "the second drop" is the second run of drops. */
function countedName(rule: CueRule): string {
  if (rule.counting === 'runStarts') return rule.kind ?? 'section'
  return rule.kind ? `${rule.kind} phrase` : 'phrase'
}

function sectionName(rule: CueRule): string {
  const kind = countedName(rule)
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

const carriesOn = (start: SectionStart): boolean =>
  typeof start.after === 'object' && start.after !== null && start.after.section === start.kind

function precedingName(start: SectionStart): string {
  if (start.after === 'trackStart') return 'opening'
  return start.after ? `after ${start.after.section}` : 'anywhere'
}

function standingName(start: SectionStart): string {
  if (carriesOn(start)) return start.standsOut ? 'long run' : 'short run'
  return start.standsOut ? 'big change' : 'small change'
}

const percent = (share: number): number => Math.round(share * 100)

export interface CuedPlace {
  /** Such as "after build" or "after drop · long run". */
  label: string
  percent: number
}

export interface CuedKind {
  kind: SectionKind
  places: CuedPlace[]
}

export interface MemorySummary {
  /** Likeliest first. */
  cued: CuedKind[]
  notCued: SectionKind[]
  leastPercent: number
  barsApart: number
}

/**
 * The section starts a memory style cues, by kind. A start cued however much the music changes
 * there reads as one place, at its own likelihood.
 */
export function memorySummary(style: MemoryCueStyle): MemorySummary {
  const used = style.starts.filter(
    ({ start, likelihood }) =>
      start.kind !== null && start.after !== null && start.standsOut !== null && likelihood >= style.cueLine
  )
  const sameStart = (a: SectionStart, b: SectionStart): boolean =>
    a.kind === b.kind && JSON.stringify(a.after) === JSON.stringify(b.after)
  const placeOf = ({ start, likelihood }: LearntStart): CuedPlace => {
    const either = used.filter((other) => sameStart(other.start, start)).length > 1
    if (!either) return { label: `${precedingName(start)} · ${standingName(start)}`, percent: percent(likelihood) }
    const unmarked = style.starts.find((other) => other.start.standsOut === null && sameStart(other.start, start))
    return { label: precedingName(start), percent: percent(unmarked?.likelihood ?? likelihood) }
  }
  const byKind = new Map<SectionKind, CuedPlace[]>()
  for (const learnt of used) {
    const kind = learnt.start.kind as SectionKind
    const places = byKind.get(kind) ?? []
    const place = placeOf(learnt)
    if (!places.some((other) => other.label === place.label)) places.push(place)
    byKind.set(kind, places)
  }
  const seen = new Set(style.starts.flatMap(({ start }) => (start.kind ? [start.kind] : [])))
  return {
    cued: [...byKind].map(([kind, places]) => ({ kind, places: places.sort((a, b) => b.percent - a.percent) })),
    notCued: [...seen].filter((kind) => !byKind.has(kind)),
    leastPercent: percent(style.cueLine),
    barsApart: style.closestCues / BEATS_PER_BAR
  }
}

export interface PadRule {
  pad: string
  rule: string
  percent: number
}

const precision = ({ cuesFound, cuesMisplaced }: LearntRule): number =>
  cuesFound / Math.max(1, cuesFound + cuesMisplaced)

export function padRules(style: HotCueStyle): PadRule[] {
  return style.pads.map(([slot, learnt]) => ({
    pad: hotCueLetter(slot),
    rule: describeRule(learnt.rule),
    percent: percent(precision(learnt))
  }))
}
