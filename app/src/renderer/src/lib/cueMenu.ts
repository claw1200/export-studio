import { BookmarkMinus, BookmarkPlus, Eraser, WandSparkles } from '@lucide/svelte'
import type { CueSort } from '../../../preload/autoCue'
import type { CuePalette } from './cuePalette.svelte'
import type { MenuEntry } from './menu'

/** "Auto cue" with a choice of memory or hot cues, for tracks, selections and playlists alike. */
export function autoCueEntry(locked: boolean, run: (sort: CueSort) => void): MenuEntry {
  return {
    label: 'Auto cue',
    icon: WandSparkles,
    disabled: locked,
    items: [
      { label: 'Memory cues', onselect: () => run('memory') },
      { label: 'Hot cues', onselect: () => run('hot') }
    ]
  }
}

/** Which cues a clear takes, in words: "memory cues", "hot cues", or both. */
export function cueSortsName(sorts: CueSort[]): string {
  return sorts.length > 1 ? 'memory and hot cues' : `${sorts[0]} cues`
}

/** "Clear cues" with a choice of memory cues, hot cues or both. */
export function clearCuesEntry(locked: boolean, clear: (sorts: CueSort[]) => void): MenuEntry {
  const choices: CueSort[][] = [['memory'], ['hot'], ['memory', 'hot']]
  return {
    label: 'Clear cues',
    icon: Eraser,
    disabled: locked,
    items: choices.map((sorts) => {
      const name = cueSortsName(sorts)
      return { label: `${name[0].toUpperCase()}${name.slice(1)}…`, danger: true, onselect: () => clear(sorts) }
    })
  }
}

/** Adds the tracks to the cue palette, or takes them out when every one is already in it. */
export function cuePaletteEntry(palette: CuePalette, ids: string[]): MenuEntry {
  const allIn = ids.length > 0 && ids.every((id) => palette.has(id))
  return allIn
    ? { label: 'Remove from cue palette', icon: BookmarkMinus, onselect: () => palette.remove(ids) }
    : { label: 'Add to cue palette', icon: BookmarkPlus, onselect: () => palette.add(ids) }
}
