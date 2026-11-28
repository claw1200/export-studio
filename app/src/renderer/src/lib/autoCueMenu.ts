import { BookmarkMinus, BookmarkPlus, WandSparkles } from '@lucide/svelte'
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

/** Adds the tracks to the cue palette, or takes them out when every one is already in it. */
export function cuePaletteEntry(palette: CuePalette, ids: string[]): MenuEntry {
  const allIn = ids.length > 0 && ids.every((id) => palette.has(id))
  return allIn
    ? { label: 'Remove from cue palette', icon: BookmarkMinus, onselect: () => palette.remove(ids) }
    : { label: 'Add to cue palette', icon: BookmarkPlus, onselect: () => palette.add(ids) }
}
