import { OUTPUT_DEVICE_SETTING, parseOutputDevice, type OutputDevice } from '../../../../shared/engine'
import { defineSetting, oneOf, setState } from '../settings'
import { clampUnit, stateFlag, storedVolume, storeStateFlag } from './stored'

export const NORMALISATIONS = ['off', '0', '-3', '-6'] as const
/** `off`, or the peak level in dBFS every track is brought to. */
export type Normalisation = (typeof NORMALISATIONS)[number]
export const DEFAULT_NORMALISATION: Normalisation = '-3'

export const NORMALISATION = defineSetting<Normalisation>('audio.normalisation', {
  tab: 'general',
  label: 'Normalise playback',
  description:
    'Every track plays with its loudest peak at this level, before the deck and master levels, so quiet and loud masters match.',
  format: '"off", or the peak level in dBFS as a string: "0", "-3" or "-6".',
  parse: oneOf(NORMALISATIONS),
  default: DEFAULT_NORMALISATION,
  formerKeys: ['normalisation']
})
export const OUTPUT_DEVICE = defineSetting<OutputDevice | null>(OUTPUT_DEVICE_SETTING, {
  tab: 'general',
  label: 'Output device',
  description: 'Where the decks and preview play.',
  format: '{ "id": …, "name": … } of a device the app has listed, or null for the system default.',
  parse: parseOutputDevice,
  default: null,
  formerKeys: ['outputDevice']
})

/** The output device, master level, mute and track normalisation, kept between sessions. One for the whole engine, whatever the decks. */
export class Output {
  volume = $state(storedVolume())
  muted = $state(stateFlag('muted'))
  normalisation = $state(NORMALISATION.value)
  /** Null is the system default. */
  device = $state<OutputDevice | null>(OUTPUT_DEVICE.value)
  /** What unmuting goes back to when the level was dragged to zero. */
  private unmuteVolume = 1

  constructor() {
    this.unmuteVolume = this.volume > 0 ? this.volume : 1
    this.apply(this.muted ? 0 : this.volume)
    this.applyNormalisation()
  }

  /** Rejects, keeping the current device, when the new one cannot be used. */
  async switchDevice(device: OutputDevice | null): Promise<void> {
    await window.audio.switchOutput(device?.id ?? null)
    this.device = device
    OUTPUT_DEVICE.set(device)
  }

  setNormalisation(normalisation: Normalisation): void {
    this.normalisation = normalisation
    NORMALISATION.set(normalisation)
    this.applyNormalisation()
  }

  setVolume(volume: number): void {
    const v = clampUnit(volume)
    this.volume = v
    if (v > 0) {
      this.unmuteVolume = v
      this.muted = false
    }
    this.apply(this.muted ? 0 : v)
    setState('volume', String(v))
    storeStateFlag('muted', this.muted)
  }

  toggleMute(): void {
    if (this.muted || this.volume === 0) {
      this.muted = false
      this.setVolume(this.unmuteVolume > 0 ? this.unmuteVolume : 1)
      return
    }
    this.muted = true
    this.apply(0)
    storeStateFlag('muted', true)
  }

  private apply(gain: number): void {
    window.audio.send({ op: 'volume', gain })
  }

  private applyNormalisation(): void {
    if (this.normalisation === 'off') window.audio.send({ op: 'stopNormalising' })
    else window.audio.send({ op: 'normalise', peakDb: Number(this.normalisation) })
  }
}
