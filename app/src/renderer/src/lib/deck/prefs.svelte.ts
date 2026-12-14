import type { Choice } from '../components/settings/choice'
import { defineSetting, flag, oneOf } from '../settings'
import { WaveformPrefs } from './display.svelte'

export type CuePlacement = 'playhead' | 'cuePoint'
export type TempoReadout = 'absolute' | 'relative'
export const QUANTISE_STEPS = ['1/8', '1/4', '1/2', '1'] as const
export type QuantiseStep = (typeof QUANTISE_STEPS)[number]

const QUANTISE_STEP_BEATS: Record<QuantiseStep, number> = { '1/8': 1 / 8, '1/4': 1 / 4, '1/2': 1 / 2, '1': 1 }

export const QUANTISE_STEP_CHOICES: Choice<QuantiseStep>[] = QUANTISE_STEPS.map((id) => ({
  id,
  label: id === '1' ? '1 beat' : id
}))

export const DEFAULT_DECK_PREFS = {
  quantise: true,
  quantiseStep: '1' as QuantiseStep,
  loadAtFirstCue: true,
  cuePlacement: 'cuePoint' as CuePlacement,
  tempoReadout: 'absolute' as TempoReadout
}

export const MEMORY_CUE_LIMIT = 10

export const QUANTISE = defineSetting('deck.quantise', {
  tab: 'general',
  label: 'Quantise',
  description: 'Snap scrubbing, cue points and new cues to the beat.',
  parse: flag,
  default: DEFAULT_DECK_PREFS.quantise,
  formerKeys: ['quantise']
})
export const QUANTISE_STEP = defineSetting<QuantiseStep>('deck.quantiseStep', {
  tab: 'general',
  label: 'Quantise to',
  description: 'The fraction of a beat quantise snaps to.',
  format: 'A fraction of a beat: "1/8", "1/4", "1/2" or "1".',
  parse: oneOf(QUANTISE_STEPS),
  default: DEFAULT_DECK_PREFS.quantiseStep
})
export const LOAD_AT_FIRST_CUE = defineSetting('deck.loadAtFirstCue', {
  tab: 'general',
  label: 'Load at first cue',
  description: 'Cue loaded tracks to their first cue.',
  parse: flag,
  default: DEFAULT_DECK_PREFS.loadAtFirstCue,
  formerKeys: ['loadAtFirstCue']
})
export const CUE_PLACEMENT = defineSetting<CuePlacement>('deck.cuePlacement', {
  tab: 'general',
  label: 'Place new cues at',
  description: 'Where new hot cues and memory cues go.',
  parse: oneOf(['playhead', 'cuePoint']),
  default: DEFAULT_DECK_PREFS.cuePlacement,
  formerKeys: ['cuePlacement']
})
export const TEMPO_READOUT = defineSetting<TempoReadout>('deck.tempoReadout', {
  tab: 'general',
  label: 'BPM and key readout',
  description: 'Show the current BPM and key, or the change. Hold the layer modifier to switch.',
  parse: oneOf(['absolute', 'relative']),
  default: DEFAULT_DECK_PREFS.tempoReadout,
  formerKeys: ['tempoReadout']
})
export const SNAP_PLAYHEAD = defineSetting('developer.snapPlayhead', {
  tab: 'developer',
  label: 'Snap playhead',
  description: 'Draw the playhead exactly where the engine reports it. Can look less smooth.',
  parse: flag,
  default: false,
  formerKeys: ['snapPlayhead']
})
export const UNLIMITED_MEMORY_CUES = defineSetting('developer.unlimitedMemoryCues', {
  tab: 'developer',
  label: 'Unlimited memory cues',
  description: `Place more than ${MEMORY_CUE_LIMIT} memory cues on a track.`,
  parse: flag,
  default: false,
  formerKeys: ['unlimitedMemoryCues']
})
export const SHOW_PHRASES = defineSetting('developer.showPhrases', {
  tab: 'developer',
  label: 'Show and edit phrases',
  description: 'Show phrases on the waveforms, and edit them in the PHRASE tab.',
  parse: flag,
  default: false,
  formerKeys: ['showPhrases']
})

/** Deck preferences that hold for every deck at once. */
export class DeckPrefs {
  readonly waveform = new WaveformPrefs()

  get quantise(): boolean {
    return QUANTISE.value
  }

  get quantiseStep(): QuantiseStep {
    return QUANTISE_STEP.value
  }

  get quantiseStepBeats(): number {
    return QUANTISE_STEP_BEATS[this.quantiseStep]
  }

  get loadAtFirstCue(): boolean {
    return LOAD_AT_FIRST_CUE.value
  }

  get cuePlacement(): CuePlacement {
    return CUE_PLACEMENT.value
  }

  get snapPlayhead(): boolean {
    return SNAP_PLAYHEAD.value
  }

  get unlimitedMemoryCues(): boolean {
    return UNLIMITED_MEMORY_CUES.value
  }

  get showPhrases(): boolean {
    return SHOW_PHRASES.value
  }

  get tempoReadout(): TempoReadout {
    return TEMPO_READOUT.value
  }

  setQuantise(on: boolean): void {
    QUANTISE.set(on)
  }

  setQuantiseStep(step: QuantiseStep): void {
    QUANTISE_STEP.set(step)
  }

  setLoadAtFirstCue(on: boolean): void {
    LOAD_AT_FIRST_CUE.set(on)
  }

  setSnapPlayhead(on: boolean): void {
    SNAP_PLAYHEAD.set(on)
  }

  setUnlimitedMemoryCues(on: boolean): void {
    UNLIMITED_MEMORY_CUES.set(on)
  }

  setShowPhrases(on: boolean): void {
    SHOW_PHRASES.set(on)
  }

  get developerOptionsAreDefault(): boolean {
    return !this.snapPlayhead && !this.unlimitedMemoryCues && !this.showPhrases && this.waveform.heightScalesAreDefault
  }

  resetDeveloperOptions(): void {
    this.setSnapPlayhead(false)
    this.setUnlimitedMemoryCues(false)
    this.setShowPhrases(false)
    this.waveform.resetHeightScales()
  }

  setCuePlacement(placement: CuePlacement): void {
    CUE_PLACEMENT.set(placement)
  }

  setTempoReadout(readout: TempoReadout): void {
    TEMPO_READOUT.set(readout)
  }
}
