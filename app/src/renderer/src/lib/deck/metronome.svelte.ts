import { METRONOME_SOUNDS, type MetronomeSound } from '../../../../shared/engine'
import type { Choice } from '../components/settings/choice'
import { whenSettingChanges } from '../settingChanges.svelte'
import { defineSetting, numberIn, oneOf } from '../settings'
import { Deck } from './deck.svelte'
import { stateFlag, storeStateFlag } from './stored'

const METRONOME_SOUND_LABELS: Record<MetronomeSound, string> = {
  tick: 'Tick',
  beep: 'Beep',
  pulse: 'Pulse',
  'hi-hat': 'Hi-hat',
  cowbell: 'Cowbell'
}

export const METRONOME_SOUND_CHOICES: Choice<MetronomeSound>[] = METRONOME_SOUNDS.map((id) => ({
  id,
  label: METRONOME_SOUND_LABELS[id]
}))

export const DEFAULT_METRONOME = { sound: 'tick' as MetronomeSound, linearGain: 0.7 }

export const METRONOME_SOUND = defineSetting<MetronomeSound>('metronome.sound', {
  tab: 'general',
  label: 'Metronome sound',
  description: 'Clicks on each beat in edit mode.',
  parse: oneOf(METRONOME_SOUNDS),
  default: DEFAULT_METRONOME.sound
})
export const METRONOME_LEVEL = defineSetting('metronome.level', {
  tab: 'general',
  label: 'Metronome level',
  description: 'Relative to the master volume.',
  parse: numberIn(0, 1),
  default: DEFAULT_METRONOME.linearGain
})

export class Metronome {
  on = $state(stateFlag('metronome'))

  constructor() {
    this.sendSound()
    this.sendLevel()
    whenSettingChanges(METRONOME_SOUND, () => this.sendSound())
    whenSettingChanges(METRONOME_LEVEL, () => this.sendLevel())
  }

  get sound(): MetronomeSound {
    return METRONOME_SOUND.value
  }

  get linearGain(): number {
    return METRONOME_LEVEL.value
  }

  setSound(sound: MetronomeSound): void {
    METRONOME_SOUND.set(sound)
  }

  setLinearGain(linearGain: number): void {
    METRONOME_LEVEL.set(linearGain)
  }

  toggle(): void {
    this.on = !this.on
    storeStateFlag('metronome', this.on)
  }

  clickAlongWith(deck: Deck): void {
    Deck.setMetronome(this.on ? deck : null)
  }

  stop(): void {
    Deck.setMetronome(null)
  }

  private sendSound(): void {
    window.audio.send({ op: 'metronomeSound', sound: this.sound })
  }

  private sendLevel(): void {
    window.audio.send({ op: 'metronomeLevel', gain: this.linearGain })
  }
}
