import { defineSetting, formerField, oneOf, type Parse } from '../settings'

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

export function withBand<T>(list: readonly T[], band: number, item: T): T[] {
  return list.map((existing, i) => (i === band ? item : existing))
}

export const isHex = (value: unknown): value is string => typeof value === 'string' && HEX.test(value)
const isOpacity = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1
const isBlend = (value: unknown): value is GlobalCompositeOperation => BLEND_MODES.some((mode) => mode.id === value)

function bandListOf<T>(valid: (item: unknown) => item is T): Parse<T[]> {
  return (raw) => (isBandList(raw, valid) ? raw : undefined)
}

const FORMER_BAND_STYLE_KEY = 'waveformBandStyle'

export const BAND_COLORS = defineSetting('waveform.bandColors', {
  tab: 'theme',
  label: '3-band colors',
  description: 'Low, mid and high band colors.',
  format: 'Three hex colors, low to high.',
  parse: bandListOf(isHex),
  default: DEFAULT_BAND_STYLE.colors,
  formerKeys: [formerField(FORMER_BAND_STYLE_KEY, 'colors', bandListOf(isHex))]
})
export const BAND_OPACITIES = defineSetting('waveform.bandOpacities', {
  tab: 'developer',
  label: '3-band opacities',
  description: 'How much lower bands show through each band.',
  format: 'Three numbers from 0 to 1, low to high.',
  parse: bandListOf(isOpacity),
  default: DEFAULT_BAND_STYLE.layeredOpacities,
  formerKeys: [formerField(FORMER_BAND_STYLE_KEY, 'layeredOpacities', bandListOf(isOpacity))]
})
const parseBlend = oneOf(BLEND_MODES.map((mode) => mode.id))
export const BAND_BLEND = defineSetting('waveform.bandBlend', {
  tab: 'developer',
  label: 'Blend',
  description: 'How each band mixes with the bands beneath.',
  parse: parseBlend,
  default: DEFAULT_BAND_STYLE.blend,
  formerKeys: [formerField(FORMER_BAND_STYLE_KEY, 'blend', parseBlend)]
})

/** How the 3-band waveforms are coloured and layered. */
class BandStyle {
  get colors(): readonly string[] {
    return BAND_COLORS.value
  }

  /** Where a band overlaps the bands beneath it; elsewhere it is drawn solid. */
  get layeredOpacities(): readonly number[] {
    return BAND_OPACITIES.value
  }

  get blend(): GlobalCompositeOperation {
    return BAND_BLEND.value
  }

  setColor(band: number, color: string): void {
    const hex = color.toLowerCase()
    if (isHex(hex)) BAND_COLORS.set(withBand(this.colors, band, hex))
  }

  setLayeredOpacity(band: number, opacity: number): void {
    BAND_OPACITIES.set(withBand(this.layeredOpacities, band, Math.min(1, Math.max(0, opacity))))
  }

  setBlend(blend: string): void {
    if (isBlend(blend)) BAND_BLEND.set(blend)
  }

  get colorsAreDefault(): boolean {
    return sameBands(this.colors, DEFAULT_BAND_STYLE.colors)
  }

  resetColors(): void {
    BAND_COLORS.reset()
  }

  get layeringIsDefault(): boolean {
    return (
      this.blend === DEFAULT_BAND_STYLE.blend && sameBands(this.layeredOpacities, DEFAULT_BAND_STYLE.layeredOpacities)
    )
  }

  resetLayering(): void {
    BAND_OPACITIES.reset()
    BAND_BLEND.reset()
  }
}

export const bandStyle = new BandStyle()
