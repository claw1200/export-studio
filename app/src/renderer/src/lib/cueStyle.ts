import type { CueRule, CueStyle, LearntStart, SectionStart } from '../../../preload/autoCue'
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

const withArticle = (noun: string): string => `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`

function precedingName(start: SectionStart): string {
  if (start.after === null) return ''
  if (start.after === 'trackStart') return ' opening the track'
  return ` after ${withArticle(start.after.section)}`
}

function standingName(start: SectionStart): string {
  if (start.standsOut === null) return ''
  if (carriesOn(start)) return start.standsOut ? ', after a long run of it' : ', early in a run of it'
  return start.standsOut ? ', where the music changes more than usual' : ', where the music changes less than usual'
}

/** A sort of section start in words, such as "A drop after a build, where the music changes more than usual". */
export function describeStart(start: SectionStart): string {
  const named = withArticle(start.kind ?? 'section') + precedingName(start) + standingName(start)
  return named[0].toUpperCase() + named.slice(1)
}

const isNarrowest = ({ start }: LearntStart): boolean =>
  start.kind !== null && start.after !== null && start.standsOut !== null

export interface StyleRow {
  label: string
  tally: string
}

/** A learnt style as lines to read: for memory cues the section starts it cues, for hot cues each pad. */
export function styleRows(style: CueStyle): StyleRow[] {
  if (style.cues === 'memory') {
    return style.starts
      .filter((learnt) => isNarrowest(learnt) && learnt.likelihood >= style.cueLine)
      .map(({ start, cued, seen, likelihood }) => ({
        label: describeStart(start),
        tally: `${Math.round(likelihood * 100)}%, ${cued} of ${seen}`
      }))
  }
  return style.pads.map(([slot, { rule, cuesFound, cuesMisplaced }]) => ({
    label: `Pad ${hotCueLetter(slot)}: ${describeRule(rule)}`,
    tally: `right ${cuesFound}, wrong ${cuesMisplaced}`
  }))
}
