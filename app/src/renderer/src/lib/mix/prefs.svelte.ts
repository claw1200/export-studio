import type { SwapRange } from '../crossfade'
import { defineSetting, flag, oneOf, type Setting } from '../settings'
import type { KeyMatch } from './harmonic'

export type CurveId = 'smooth' | 'normal' | 'sharp'
export type SwapTimingId = 'early' | 'centre' | 'late'
export type MixerLayoutId = 'simple' | 'eq'

export const MIXER_LAYOUTS: { id: MixerLayoutId; label: string }[] = [
  { id: 'simple', label: 'Simple' },
  { id: 'eq', label: '3-band EQ' }
]

/** Crossfader curves, by how far each deck holds full level as the fader moves away. See `crossfade`. */
export const CURVES: { id: CurveId; label: string; curve: number }[] = [
  { id: 'smooth', label: 'Smooth', curve: 0 },
  { id: 'normal', label: 'Normal', curve: 0.5 },
  { id: 'sharp', label: 'Sharp', curve: 0.75 }
]

/** Where on the fade the bass swaps. See `bassSwap`. */
export const SWAP_TIMINGS: { id: SwapTimingId; label: string; range: SwapRange }[] = [
  { id: 'early', label: 'Early', range: { start: 0, end: 0.5 } },
  { id: 'centre', label: 'Centre', range: { start: 0.25, end: 0.75 } },
  { id: 'late', label: 'Late', range: { start: 0.5, end: 1 } }
]

export type KeyHighlightId = 'off' | KeyMatch

/** The loosest key match the browser highlights against the master deck. See `keyMatch`. */
export const KEY_HIGHLIGHTS: { id: KeyHighlightId; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'same', label: 'Same' },
  { id: 'relative', label: 'Relative' },
  { id: 'adjacent', label: '±1' },
  { id: 'two', label: '+2' },
  { id: 'boost', label: '+7' }
]

export const DEFAULT_MIXER_LAYOUT_ID: MixerLayoutId = 'simple'
export const DEFAULT_CURVE_ID: CurveId = 'normal'
export const DEFAULT_SWAP_TIMING_ID: SwapTimingId = 'centre'
export const DEFAULT_KEY_HIGHLIGHT_ID: KeyHighlightId = 'adjacent'
export const DEFAULT_AUTO_MASTER = true

function choiceSetting<T extends string>(key: string, options: { id: T }[], fallback: T): Setting<T> {
  return defineSetting(key, { tab: 'mix', parse: oneOf(options.map((o) => o.id)), default: fallback })
}

const MIXER_LAYOUT = choiceSetting('mix.mixerLayout', MIXER_LAYOUTS, DEFAULT_MIXER_LAYOUT_ID)
const CURVE = choiceSetting('mix.curve', CURVES, DEFAULT_CURVE_ID)
const SWAP_TIMING = choiceSetting('mix.swapTiming', SWAP_TIMINGS, DEFAULT_SWAP_TIMING_ID)
const KEY_HIGHLIGHT = choiceSetting('mix.keyHighlight', KEY_HIGHLIGHTS, DEFAULT_KEY_HIGHLIGHT_ID)
const AUTO_MASTER = defineSetting('mix.autoMaster', { tab: 'mix', parse: flag, default: DEFAULT_AUTO_MASTER })

/** How mix mode's mixer, crossfader, bass swap, master deck and key highlighting behave, kept between sessions. */
export class MixPrefs {
  mixerLayoutId = $state<MixerLayoutId>(MIXER_LAYOUT.value)
  curveId = $state<CurveId>(CURVE.value)
  swapTimingId = $state<SwapTimingId>(SWAP_TIMING.value)
  /** The deck that alone has sound becomes the master. See `Mixer.makeSoleAudibleDeckMaster`. */
  autoMaster = $state(AUTO_MASTER.value)
  keyHighlightId = $state<KeyHighlightId>(KEY_HIGHLIGHT.value)

  get hasEqKnobs(): boolean {
    return this.mixerLayoutId === 'eq'
  }

  get curve(): number {
    return CURVES.find((c) => c.id === this.curveId)!.curve
  }

  get swapRange(): SwapRange {
    return SWAP_TIMINGS.find((t) => t.id === this.swapTimingId)!.range
  }

  /** The loosest match highlighted, or null when highlighting is off. */
  get keyCutoff(): KeyMatch | null {
    return this.keyHighlightId === 'off' ? null : this.keyHighlightId
  }

  setMixerLayout(id: MixerLayoutId): void {
    this.mixerLayoutId = id
    MIXER_LAYOUT.set(id)
  }

  setCurve(id: CurveId): void {
    this.curveId = id
    CURVE.set(id)
  }

  setSwapTiming(id: SwapTimingId): void {
    this.swapTimingId = id
    SWAP_TIMING.set(id)
  }

  setKeyHighlight(id: KeyHighlightId): void {
    this.keyHighlightId = id
    KEY_HIGHLIGHT.set(id)
  }

  setAutoMaster(on: boolean): void {
    this.autoMaster = on
    AUTO_MASTER.set(on)
  }
}
