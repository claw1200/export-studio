import { defineSetting, formerField, type Parse } from '../settings'

export const BAND_NAMES_LOW_TO_HIGH = ['Low', 'Mid', 'High'] as const

export const BLEND_MODES: { id: GlobalCompositeOperation; label: string }[] = [
  { id: 'source-over', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'lighter', label: 'Add' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'soft-light', label: 'Soft light' },
  { id: 'hard-light', label: 'Hard light' },
  { id: 'color-dodge', label: 'Color dodge' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'difference', label: 'Difference' }
]

interface BandStyleValues {
  colors: string[]
  layeredOpacities: number[]
  blend: GlobalCompositeOperation
}

export const DEFAULT_BAND_STYLE: Readonly<BandStyleValues> = {
  colors: ['#0054e1', '#f7a102', '#ffffff'],
  layeredOpacities: [1, 0.85, 0.85],
  blend: 'hard-light'
}

const HEX = /^#[0-9a-f]{6}$/

export function isBandList<T>(value: unknown, valid: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.length === BAND_NAMES_LOW_TO_HIGH.length && value.every(valid)
}

export function sameBands<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.every((item, band) => item === b[band])
}

export const isHex = (value: unknown): value is string => typeof value === 'string' && HEX.test(value)
const isOpacity = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1
const isBlend = (value: unknown): value is GlobalCompositeOperation => BLEND_MODES.some((mode) => mode.id === value)

function bandListOf<T>(valid: (item: unknown) => item is T): Parse<T[]> {
  return (raw) => (isBandList(raw, valid) ? raw : undefined)
}

const FORMER_BAND_STYLE_KEY = 'waveformBandStyle'

const COLORS = defineSetting('waveform.bandColors', {
  tab: 'theme',
  parse: bandListOf(isHex),
  default: DEFAULT_BAND_STYLE.colors,
  formerKeys: [formerField(FORMER_BAND_STYLE_KEY, 'colors', bandListOf(isHex))]
})
const LAYERED_OPACITIES = defineSetting('waveform.bandOpacities', {
  tab: 'developer',
  parse: bandListOf(isOpacity),
  default: DEFAULT_BAND_STYLE.layeredOpacities,
  formerKeys: [formerField(FORMER_BAND_STYLE_KEY, 'layeredOpacities', bandListOf(isOpacity))]
})
const parseBlend: Parse<GlobalCompositeOperation> = (raw) => (isBlend(raw) ? raw : undefined)
const BLEND = defineSetting('waveform.bandBlend', {
  tab: 'developer',
  parse: parseBlend,
  default: DEFAULT_BAND_STYLE.blend,
  formerKeys: [formerField(FORMER_BAND_STYLE_KEY, 'blend', parseBlend)]
})

/** How the 3-band waveforms are coloured and layered, kept between sessions. */
class BandStyle {
  private values = $state<BandStyleValues>({
    colors: [...COLORS.value],
    layeredOpacities: [...LAYERED_OPACITIES.value],
    blend: BLEND.value
  })

  get colors(): readonly string[] {
    return this.values.colors
  }

  /** Where a band overlaps the bands beneath it; elsewhere it is drawn solid. */
  get layeredOpacities(): readonly number[] {
    return this.values.layeredOpacities
  }

  get blend(): GlobalCompositeOperation {
    return this.values.blend
  }

  setColor(band: number, color: string): void {
    const hex = color.toLowerCase()
    if (!isHex(hex)) return
    this.values.colors[band] = hex
    this.save()
  }

  setLayeredOpacity(band: number, opacity: number): void {
    this.values.layeredOpacities[band] = Math.min(1, Math.max(0, opacity))
    this.save()
  }

  setBlend(blend: string): void {
    if (!isBlend(blend)) return
    this.values.blend = blend
    this.save()
  }

  get colorsAreDefault(): boolean {
    return sameBands(this.values.colors, DEFAULT_BAND_STYLE.colors)
  }

  resetColors(): void {
    this.values.colors = [...DEFAULT_BAND_STYLE.colors]
    this.save()
  }

  get layeringIsDefault(): boolean {
    return (
      this.values.blend === DEFAULT_BAND_STYLE.blend &&
      sameBands(this.values.layeredOpacities, DEFAULT_BAND_STYLE.layeredOpacities)
    )
  }

  resetLayering(): void {
    this.values.layeredOpacities = [...DEFAULT_BAND_STYLE.layeredOpacities]
    this.values.blend = DEFAULT_BAND_STYLE.blend
    this.save()
  }

  private save(): void {
    COLORS.set($state.snapshot(this.values.colors))
    LAYERED_OPACITIES.set($state.snapshot(this.values.layeredOpacities))
    BLEND.set(this.values.blend)
  }
}

export const bandStyle = new BandStyle()
