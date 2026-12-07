import { saveOutputDevice, savedOutputDevice, type OutputDevice } from '../../../../shared/engine'
import { getSetting, setSetting, setState } from '../settings'
import { clampUnit, stateFlag, storedChoice, storedVolume, storeStateFlag } from './stored'

export const NORMALISATIONS = ['off', '0', '-3', '-6'] as const
/** `off`, or the peak level in dBFS every track is brought to. */
export type Normalisation = (typeof NORMALISATIONS)[number]
export const DEFAULT_NORMALISATION: Normalisation = '-3'

/** The output device, master level, mute and track normalisation, kept between sessions. One for the whole engine, whatever the decks. */
export class Output {
  volume = $state(storedVolume())
  muted = $state(stateFlag('muted'))
  normalisation = $state(storedChoice('normalisation', NORMALISATIONS, DEFAULT_NORMALISATION))
  /** Null is the system default. */
  device = $state<OutputDevice | null>(savedOutputDevice(getSetting))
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
    saveOutputDevice(setSetting, device)
  }

  setNormalisation(normalisation: Normalisation): void {
    this.normalisation = normalisation
    setSetting('normalisation', normalisation)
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
