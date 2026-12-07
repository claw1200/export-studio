import { defineSetting } from '../settings'
import { isBandList, isHex, sameBands } from './bandStyle.svelte'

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
  private stops = $state([...RGB_GRADIENT.value])

  get stopsLowToHigh(): readonly string[] {
    return this.stops
  }

  setStop(band: number, color: string): void {
    const hex = color.toLowerCase()
    if (!isHex(hex)) return
    this.stops[band] = hex
    this.save()
  }

  get isDefault(): boolean {
    return sameBands(this.stops, DEFAULT_RGB_GRADIENT)
  }

  reset(): void {
    this.stops = [...DEFAULT_RGB_GRADIENT]
    this.save()
  }

  private save(): void {
    RGB_GRADIENT.set($state.snapshot(this.stops))
  }
}

export const rgbGradient = new RgbGradient()
