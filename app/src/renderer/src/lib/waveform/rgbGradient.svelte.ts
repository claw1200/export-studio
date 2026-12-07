import { defineSetting } from '../settings'
import { isBandList, isHex, sameBands, withBand } from './bandStyle.svelte'

export const DEFAULT_RGB_GRADIENT: readonly string[] = ['#0054ff', '#02cff7', '#ffffff']

export const RGB_GRADIENT = defineSetting<readonly string[]>('waveform.rgbGradient', {
  tab: 'theme',
  label: 'Waveform gradient',
  description: 'Low, mid and high colors used by custom colors.',
  format: 'Three hex colors, low to high.',
  parse: (raw) => (isBandList(raw, isHex) ? raw : undefined),
  default: DEFAULT_RGB_GRADIENT,
  formerKeys: ['waveformRgbGradient']
})

/** The colours, low band to high, that an RGB waveform coloured from the audio runs through. */
class RgbGradient {
  get stopsLowToHigh(): readonly string[] {
    return RGB_GRADIENT.value
  }

  setStop(band: number, color: string): void {
    const hex = color.toLowerCase()
    if (isHex(hex)) RGB_GRADIENT.set(withBand(this.stopsLowToHigh, band, hex))
  }

  get isDefault(): boolean {
    return sameBands(this.stopsLowToHigh, DEFAULT_RGB_GRADIENT)
  }

  reset(): void {
    RGB_GRADIENT.reset()
  }
}

export const rgbGradient = new RgbGradient()
