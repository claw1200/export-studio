import { Listeners } from '../listeners'
import { whenSettingChanges } from '../settingChanges.svelte'
import { defineSetting, flag, getState, numberIn, oneOf, type Setting, setState, wholeNumberIn } from '../settings'
import type { Waveform, WaveformMode } from '../waveform/data'
import type { WidthFraction } from '../waveform/frame'
import { gradientColors, pendingColors } from '../waveform/gradientColors'
import { rgbGradient } from '../waveform/rgbGradient.svelte'
import type { PlayheadMotion } from './playheadMotion'
import type { Percent } from './stored'
import { WaveformWindow } from './waveformWindow.svelte'
import { WaveLoader, type WaveSamples } from './waves.svelte'

/** What changed in the waveform preferences, so each deck can decide whether to fetch again. */
type WaveformChange =
  { kind: 'mode' } | { kind: 'rgbColorSource' } | { kind: 'quality'; mode: WaveformMode; wasOff: boolean }

export const MAX_QUALITY: Record<WaveformMode, Percent> = { rgb: 100, '3band': 25 }
export const DEFAULT_QUALITIES: Record<WaveformMode, Percent> = { rgb: 30, '3band': 25 }
export const DEFAULT_FALL_BLOCKS_PER_QUALITY = 1.3
export const DEFAULT_CUSTOM_RGB_COLORS = true

function qualitySetting(
  mode: WaveformMode,
  { key, label, formerKey }: { key: string; label: string; formerKey: string }
): Setting<Percent> {
  const waveform = mode === 'rgb' ? 'color' : '3-band'
  return defineSetting(key, {
    tab: 'display',
    label,
    description: `Draw the ${waveform} waveform from the audio. Off uses the rekordbox waveform.`,
    parse: wholeNumberIn(0, MAX_QUALITY[mode]),
    default: DEFAULT_QUALITIES[mode],
    formerKeys: [formerKey, 'waveQuality']
  })
}

export const WAVEFORM_QUALITIES: Record<WaveformMode, Setting<Percent>> = {
  rgb: qualitySetting('rgb', { key: 'waveform.rgbQuality', label: 'Color quality', formerKey: 'waveQualityRgb' }),
  '3band': qualitySetting('3band', {
    key: 'waveform.threeBandQuality',
    label: '3-band quality',
    formerKey: 'waveQuality3band'
  })
}

const WAVEFORM_MODES = Object.keys(WAVEFORM_QUALITIES) as WaveformMode[]

export const MAX_FALL_BLOCKS_PER_QUALITY = 10
export const FALL_BLOCKS_PER_QUALITY_STEP = 0.05
export const THREE_BAND_SMOOTHING = defineSetting('waveform.threeBandSmoothing', {
  tab: 'display',
  label: 'Smoothing',
  description: 'How gently the 3-band waveform falls after each peak.',
  parse: numberIn(0, MAX_FALL_BLOCKS_PER_QUALITY),
  default: DEFAULT_FALL_BLOCKS_PER_QUALITY,
  formerKeys: ['fallBlocksPerQuality']
})
export const CUSTOM_RGB_COLORS = defineSetting('waveform.customRgbColors', {
  tab: 'theme',
  label: 'Custom colors',
  description: 'Color the waveform by frequency. Off uses the rekordbox colors.',
  parse: flag,
  default: DEFAULT_CUSTOM_RGB_COLORS,
  formerKeys: ['waveformCustomRgbColors']
})

export type WaveformView = 'detail' | 'overview'

export type PlayheadPlacement = 'centre' | 'leftThird' | 'leftEdge'
export const DEFAULT_PLAYHEAD_PLACEMENT: PlayheadPlacement = 'centre'
const PLAYHEAD_AT: Record<PlayheadPlacement, WidthFraction> = { centre: 1 / 2, leftThird: 1 / 3, leftEdge: 1 / 10 }
export const PLAYHEAD_PLACEMENT = defineSetting<PlayheadPlacement>('waveform.playheadPlacement', {
  tab: 'display',
  label: 'Playhead position',
  description: 'Where the playhead starts from. Further left shows more of what is coming up.',
  parse: oneOf(['centre', 'leftThird', 'leftEdge']),
  default: DEFAULT_PLAYHEAD_PLACEMENT,
  formerKeys: ['playheadPlacement']
})

export const DEFAULT_PLAYHEAD_MOVEMENT: Percent = 0
export const PLAYHEAD_MOVEMENT = defineSetting<Percent>('waveform.playheadMovement', {
  tab: 'display',
  label: 'Playhead movement',
  description: 'At 0% only the waveform moves. At 100% only the playhead does.',
  parse: wholeNumberIn(0, 100),
  default: DEFAULT_PLAYHEAD_MOVEMENT
})

export const MIN_HEIGHT_SCALE = 0.5
const DEFAULT_HEIGHT_SCALE = 0.85
export const HEIGHT_SCALE_STEP = 0.05

function heightScaleSetting({
  key,
  label,
  description,
  formerKey
}: {
  key: string
  label: string
  description: string
  formerKey: string
}): Setting<number> {
  return defineSetting(key, {
    tab: 'developer',
    label,
    description,
    parse: numberIn(MIN_HEIGHT_SCALE, 1),
    default: DEFAULT_HEIGHT_SCALE,
    formerKeys: [formerKey]
  })
}

export const WAVEFORM_HEIGHTS: Record<WaveformView, Setting<number>> = {
  detail: heightScaleSetting({
    key: 'waveform.playerHeight',
    label: 'Player waveform',
    description: 'The scrolling waveform on each deck.',
    formerKey: 'waveHeightScaleDetail'
  }),
  overview: heightScaleSetting({
    key: 'waveform.overviewHeight',
    label: 'Overview waveforms',
    description: 'The whole-track waveform on decks and in the browser.',
    formerKey: 'waveHeightScaleOverview'
  })
}

function snapToStep(value: number, min: number, max: number, step: number): number {
  const steps = Math.round(Math.min(max, Math.max(min, value)) / step)
  return Number((steps * step).toFixed(2))
}

/** How every deck's waveforms are drawn. */
export class WaveformPrefs {
  mode = $state<WaveformMode>((getState('waveformMode') as WaveformMode) || '3band')
  readonly qualities: Record<WaveformMode, Percent> = $derived({
    rgb: WAVEFORM_QUALITIES.rgb.value,
    '3band': WAVEFORM_QUALITIES['3band'].value
  })
  readonly heightScales: Record<WaveformView, number> = $derived({
    detail: WAVEFORM_HEIGHTS.detail.value,
    overview: WAVEFORM_HEIGHTS.overview.value
  })
  zoom = $state(Number(getState('waveformZoom')) || 1)

  private changed = new Listeners<[change: WaveformChange]>()

  constructor() {
    for (const mode of WAVEFORM_MODES) {
      whenSettingChanges(WAVEFORM_QUALITIES[mode], (_quality, previous) =>
        this.emit({ kind: 'quality', mode, wasOff: previous <= 0 })
      )
    }
    whenSettingChanges(CUSTOM_RGB_COLORS, () => this.emit({ kind: 'rgbColorSource' }))
  }

  get fallBlocksPerQuality(): number {
    return THREE_BAND_SMOOTHING.value
  }

  get customRgbColors(): boolean {
    return CUSTOM_RGB_COLORS.value
  }

  get playheadPlacement(): PlayheadPlacement {
    return PLAYHEAD_PLACEMENT.value
  }

  get playheadMovement(): Percent {
    return PLAYHEAD_MOVEMENT.value
  }

  subscribe(listener: (change: WaveformChange) => void): () => void {
    return this.changed.add(listener)
  }

  get quality(): Percent {
    return this.qualities[this.mode]
  }

  get fallBlocks(): number {
    return Math.round(this.fallBlocksPerQuality * this.qualities['3band'])
  }

  get rgbColorsFromAudio(): boolean {
    return this.mode === 'rgb' && this.customRgbColors
  }

  get needsBands(): boolean {
    return this.mode === '3band' || this.rgbColorsFromAudio
  }

  /** One colour per waveform entry: rekordbox's, or with custom colours on, the gradient over `bands` (grey until in). */
  rgbColors(
    rekordboxColors: Uint8Array | undefined,
    entriesPerSecond: number,
    entries: number,
    bands: Uint8Array | undefined,
    bandsPerSecond: number | undefined
  ): Uint8Array | undefined {
    if (!this.customRgbColors) return rekordboxColors
    const { stopsLowToHigh } = rgbGradient
    const computed =
      bands && bandsPerSecond ? gradientColors(bands, bandsPerSecond, entriesPerSecond, entries, stopsLowToHigh) : null
    return computed ?? pendingColors(entries)
  }

  setMode(mode: WaveformMode): void {
    if (this.mode === mode) return
    this.mode = mode
    setState('waveformMode', mode)
    this.emit({ kind: 'mode' })
  }

  setQuality(mode: WaveformMode, quality: Percent): void {
    WAVEFORM_QUALITIES[mode].set(Math.min(MAX_QUALITY[mode], Math.max(0, Math.round(quality))))
  }

  setFallBlocksPerQuality(scale: number): void {
    THREE_BAND_SMOOTHING.set(snapToStep(scale, 0, MAX_FALL_BLOCKS_PER_QUALITY, FALL_BLOCKS_PER_QUALITY_STEP))
  }

  setCustomRgbColors(on: boolean): void {
    CUSTOM_RGB_COLORS.set(on)
  }

  setHeightScale(view: WaveformView, scale: number): void {
    WAVEFORM_HEIGHTS[view].set(snapToStep(scale, MIN_HEIGHT_SCALE, 1, HEIGHT_SCALE_STEP))
  }

  get heightScalesAreDefault(): boolean {
    return Object.values(this.heightScales).every((scale) => scale === DEFAULT_HEIGHT_SCALE)
  }

  resetHeightScales(): void {
    this.setHeightScale('detail', DEFAULT_HEIGHT_SCALE)
    this.setHeightScale('overview', DEFAULT_HEIGHT_SCALE)
  }

  setPlayheadPlacement(placement: PlayheadPlacement): void {
    PLAYHEAD_PLACEMENT.set(placement)
  }

  setPlayheadMovement(movement: Percent): void {
    PLAYHEAD_MOVEMENT.set(movement)
  }

  get playheadMotion(): PlayheadMotion {
    return { restingAt: PLAYHEAD_AT[this.playheadPlacement], playheadShare: this.playheadMovement / 100 }
  }

  setZoom(zoom: number): void {
    this.zoom = Math.max(0.25, Math.min(64, zoom))
    setState('waveformZoom', String(this.zoom))
  }

  private emit(change: WaveformChange): void {
    this.changed.notify(change)
  }
}

/** One deck's waveform samples, drawn as the shared preferences say. */
export class WaveformDisplay {
  readonly window: WaveformWindow
  private readonly waves = new WaveLoader()
  private readonly trackId: () => string | null
  private readonly isLoose: () => boolean

  /** `trackId` is the loaded track. `isLoose` is a file that is not in the collection. */
  constructor(
    private readonly prefs: WaveformPrefs,
    trackId: () => string | null,
    isLoose: () => boolean
  ) {
    this.trackId = trackId
    this.isLoose = isLoose
    this.window = new WaveformWindow(prefs)
    prefs.subscribe((change) => {
      if (change.kind === 'mode' || change.kind === 'rgbColorSource') this.reload()
      else if (change.mode !== prefs.mode) return
      else if (this.isLoose() || prefs.quality <= 0 || change.wasOff) this.reload()
    })
  }

  get mode(): WaveformMode {
    return this.prefs.mode
  }

  get quality(): number {
    return this.prefs.quality
  }

  get fallBlocks(): number {
    return this.prefs.fallBlocks
  }

  get zoom(): number {
    return this.prefs.zoom
  }

  get heightScales(): Record<WaveformView, number> {
    return this.prefs.heightScales
  }

  get samples(): WaveSamples | null {
    return this.waves.samples
  }

  rgbColors(wf: Waveform): Uint8Array | undefined {
    const samples = this.waves.samples
    return this.prefs.rgbColors(wf.rgbColors, wf.rate, wf.length, samples?.bands, samples?.bandRate)
  }

  /** True when the samples were generated at the resolution they should be drawn at. */
  get prepared(): boolean {
    return this.waves.prepared
  }

  /** Samples for the canvas. A loose file always draws its own; a collection track only while quality is on. */
  get paintSamples(): WaveSamples | null {
    if (this.prepared) return this.samples
    return this.quality > 0 ? this.samples : null
  }

  /**
   * Stride passed to the canvas. Loose samples are already as coarse as their quality, so every
   * entry is drawn. Collection samples are a full scan, thinned here.
   */
  get paintQuality(): number {
    return this.prepared ? 100 : this.quality
  }

  get paintFall(): number {
    const looseAtCoarsest = this.prepared && this.quality <= 0
    return looseAtCoarsest ? 0 : this.fallBlocks
  }

  setMode(mode: WaveformMode): void {
    this.prefs.setMode(mode)
  }

  setZoom(zoom: number): void {
    this.prefs.setZoom(zoom)
  }

  /** Fetches the samples for the loaded track, or drops them when they are not drawn. */
  reload(): void {
    const id = this.trackId()
    if (!id) {
      this.waves.clear()
      return
    }
    if (this.isLoose()) {
      this.waves.loadLoose(id, this.prefs.needsBands, this.quality)
      return
    }
    if (this.quality <= 0 && !this.prefs.rgbColorsFromAudio) this.waves.clear()
    else this.waves.load(id, this.prefs.needsBands)
  }
}
