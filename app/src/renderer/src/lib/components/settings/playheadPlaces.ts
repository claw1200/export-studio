import type { PlayheadPlacement } from '$lib/deck/display.svelte'
import type { PlayheadPlace } from '$lib/deck/playheadMotion'
import type { Choice } from './choice'

export const PLAYHEAD_PLACEMENTS: Choice<PlayheadPlacement>[] = [
  { id: 'centre', label: 'Centre' },
  { id: 'leftThird', label: 'Left third' }
]

export const PLAYHEAD_RETURN_PLACES: Choice<PlayheadPlace>[] = [
  ...PLAYHEAD_PLACEMENTS,
  { id: 'leftEdge', label: 'Left edge' }
]
