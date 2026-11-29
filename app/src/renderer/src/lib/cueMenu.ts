import { BookmarkMinus, BookmarkPlus, Eraser, Flag, WandSparkles } from '@lucide/svelte'
import type { CueSort } from '../../../preload/autoCue'
import type { CuePalette } from './cuePalette.svelte'
import { SEPARATOR, type MenuEntry } from './menu'

/** Which cues a clear takes, in words: "memory cues", "hot cues", or both. */
export function cueSortsName(sorts: CueSort[]): string {
  return sorts.length > 1 ? 'memory and hot cues' : `${sorts[0]} cues`
}

/** Adds the tracks to the cue palette, or takes them out when every one is already in it. */
function cuePaletteEntry(palette: CuePalette, ids: string[]): MenuEntry {
  const allIn = ids.length > 0 && ids.every((id) => palette.has(id))
  return allIn
    ? { label: 'Remove from cue palette', icon: BookmarkMinus, onselect: () => palette.remove(ids) }
    : { label: 'Add to cue palette', icon: BookmarkPlus, onselect: () => palette.add(ids) }
}

export interface CueActions {
  autoCue: (sort: CueSort) => void
  clear: (sorts: CueSort[]) => void
}

/** "Cues": auto cue, the cue palette and clearing, for tracks and selections. */
export function cuesEntry(locked: boolean, palette: CuePalette, ids: string[], actions: CueActions): MenuEntry {
  const autoCue = (sort: CueSort): MenuEntry => ({
    label: `Auto cue ${sort} cues`,
    icon: WandSparkles,
    disabled: locked,
    onselect: () => actions.autoCue(sort)
  })
  const clearChoices: CueSort[][] = [['memory'], ['hot'], ['memory', 'hot']]
  const clear = (sorts: CueSort[]): MenuEntry => ({
    label: `Clear ${cueSortsName(sorts)}…`,
    icon: Eraser,
    danger: true,
    disabled: locked,
    onselect: () => actions.clear(sorts)
  })
  return {
    label: 'Cues',
    icon: Flag,
    items: [
      autoCue('memory'),
      autoCue('hot'),
      SEPARATOR,
      cuePaletteEntry(palette, ids),
      SEPARATOR,
      ...clearChoices.map(clear)
    ]
  }
}
