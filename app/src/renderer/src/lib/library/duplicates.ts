import { keyMatch, withinCutoff } from '../mix/harmonic'
import type { DuplicateRules, Track } from '../types'
import {
  artistInAnyOrder,
  artistNames,
  artistWords,
  normalizeMatchText,
  titleWithoutRemixer,
  titleWithoutVersion
} from './trackNames'

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

const BPM_ROUNDING_ERROR = 0.001

const COPIES: DuplicateRules = {
  title: 'exact',
  artist: 'exact',
  key: null,
  bpmTolerance: null,
  halfAndDoubleTime: false,
  durationTolerance: 2,
  fileSize: false
}

export const DUPLICATE_PRESETS = [
  { id: 'copies', label: 'Copies', rules: COPIES },
  {
    id: 'versions',
    label: 'Other versions',
    rules: { ...COPIES, title: 'anyVersion', artist: 'shared', bpmTolerance: 1, durationTolerance: null }
  },
  {
    id: 'remixes',
    label: 'Versions and remixes',
    rules: { ...COPIES, title: 'anyRemix', artist: 'shared', durationTolerance: null }
  }
] as const satisfies { id: string; label: string; rules: DuplicateRules }[]

export type DuplicatePresetId = (typeof DUPLICATE_PRESETS)[number]['id']

export function defaultDuplicateRules(): DuplicateRules {
  return { ...COPIES }
}

export function presetOf(rules: DuplicateRules): DuplicatePresetId | null {
  const fields = Object.keys(COPIES) as (keyof DuplicateRules)[]
  const preset = DUPLICATE_PRESETS.find((item) => fields.every((field) => item.rules[field] === rules[field]))
  return preset?.id ?? null
}

/** Key, BPM and duration alone would group unrelated tracks. */
export function identifiesSong(rules: DuplicateRules): boolean {
  return rules.title !== 'off' || rules.artist !== 'off' || rules.fileSize
}

const TITLE_TEXT = {
  off: () => '',
  exact: normalizeMatchText,
  anyVersion: titleWithoutVersion,
  anyRemix: titleWithoutRemixer
}

function artistTexts(artist: string, rules: DuplicateRules): string[] {
  if (rules.artist === 'off') return ['']
  if (rules.artist === 'exact') return [artistInAnyOrder(artist)]
  const onlyArtistIdentifiesSong = rules.title === 'off' && !rules.fileSize
  if (!onlyArtistIdentifiesSong) return artistWords(artist)
  return [...new Set([...artistNames(artist), artistInAnyOrder(artist)])]
}

/** One for each artist name or word that could be shared. Empty when a field in use is unknown. */
function songKeys(track: Track, rules: DuplicateRules): string[] {
  const title = TITLE_TEXT[rules.title](track.title)
  if (rules.title !== 'off' && !title) return []
  if (rules.fileSize && !(track.fileSize > 0)) return []
  const size = rules.fileSize ? String(track.fileSize) : ''
  return artistTexts(track.artist, rules)
    .filter((artist) => title || artist || size)
    .map((artist) => [title, artist, size].join('\u0000'))
}

function bpmsMatch(a: number, b: number, tolerance: number, halfAndDoubleTime: boolean): boolean {
  if (!(a > 0 && b > 0)) return false
  const gaps = halfAndDoubleTime ? [a - b, a * 2 - b, a - b * 2] : [a - b]
  return gaps.some((gap) => Math.abs(gap) <= tolerance + BPM_ROUNDING_ERROR)
}

function soundsAlike(a: Track, b: Track, rules: DuplicateRules): boolean {
  const { key, bpmTolerance, halfAndDoubleTime, durationTolerance } = rules
  if (durationTolerance != null && Math.abs(a.duration - b.duration) > durationTolerance) return false
  if (bpmTolerance != null && !bpmsMatch(a.bpm, b.bpm, bpmTolerance, halfAndDoubleTime)) return false
  return key == null || withinCutoff(keyMatch(a.key, b.key), key)
}

class LinkedTracks {
  private parents = new Map<Track, Track>()

  groupOf(track: Track): Track {
    let root = track
    for (let parent = this.parents.get(root); parent; parent = this.parents.get(root)) root = parent
    if (root !== track) this.parents.set(track, root)
    return root
  }

  link(a: Track, b: Track): void {
    const from = this.groupOf(b)
    const to = this.groupOf(a)
    if (from !== to) this.parents.set(from, to)
  }
}

function pushTo<K, V>(lists: Map<K, V[]>, key: K, value: V): void {
  const list = lists.get(key)
  if (list) list.push(value)
  else lists.set(key, [value])
}

/**
 * Groups of two or more tracks, ordered by title or whichever field identifies the song.
 * Every track matches at least one other in its group, so the ends of a group can differ by more than a tolerance.
 */
export function duplicateGroups(tracks: readonly Track[], rules: DuplicateRules): Track[][] {
  if (!identifiesSong(rules)) return []
  const candidates = new Map<string, Track[]>()
  for (const track of tracks) {
    for (const key of songKeys(track, rules)) pushTo(candidates, key, track)
  }

  const links = new LinkedTracks()
  for (const sameSong of candidates.values()) {
    sameSong.forEach((track, index) => {
      for (const other of sameSong.slice(index + 1)) {
        if (links.groupOf(track) !== links.groupOf(other) && soundsAlike(track, other, rules)) links.link(track, other)
      }
    })
  }

  const groups = new Map<Track, Track[]>()
  for (const [, sameSong] of [...candidates].sort(([a], [b]) => collator.compare(a, b))) {
    for (const track of sameSong) pushTo(groups, links.groupOf(track), track)
  }
  return [...groups.values()].map((group) => [...new Set(group)]).filter((group) => group.length >= 2)
}

/** Keeps each version's copies together. Prefers higher quality, then analysed, cued, and already in a playlist. */
export function rankCopies(group: readonly Track[], inPlaylist: ReadonlySet<string>): Track[] {
  const bestFirst = [...group].sort(
    (a, b) =>
      (b.bitrate || 0) - (a.bitrate || 0) ||
      Number(b.analysed) - Number(a.analysed) ||
      (b.cueCount || 0) - (a.cueCount || 0) ||
      Number(inPlaylist.has(b.id)) - Number(inPlaylist.has(a.id)) ||
      (b.fileSize || 0) - (a.fileSize || 0) ||
      collator.compare(a.path, b.path)
  )
  const versions = new Map<string, Track[]>()
  for (const track of bestFirst) pushTo(versions, normalizeMatchText(track.title), track)
  return [...versions.values()].flat()
}
