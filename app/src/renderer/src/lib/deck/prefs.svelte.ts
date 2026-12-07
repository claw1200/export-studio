import { defineSetting, flag, oneOf } from '../settings'
import { WaveformPrefs } from './display.svelte'

export type CuePlacement = 'playhead' | 'cuePoint'
export type TempoReadout = 'absolute' | 'relative'

export const DEFAULT_DECK_PREFS = {
  quantise: true,
  loadAtFirstCue: true,
  cuePlacement: 'cuePoint' as CuePlacement,
  tempoReadout: 'absolute' as TempoReadout
}

export const MEMORY_CUE_LIMIT = 10

export const QUANTISE = defineSetting('deck.quantise', {
  tab: 'general',
  label: 'Quantise',
  description: 'Scrubbing, the cue point and new cues snap to the nearest beat.',
  parse: flag,
  default: DEFAULT_DECK_PREFS.quantise,
  formerKeys: ['quantise']
})
export const LOAD_AT_FIRST_CUE = defineSetting('deck.loadAtFirstCue', {
  tab: 'general',
  label: 'Load at first cue',
  description: 'Loaded tracks are cued to their first hot cue or memory cue.',
  parse: flag,
  default: DEFAULT_DECK_PREFS.loadAtFirstCue,
  formerKeys: ['loadAtFirstCue']
})
export const CUE_PLACEMENT = defineSetting<CuePlacement>('deck.cuePlacement', {
  tab: 'general',
  label: 'Place new cues at',
  description: 'Where to place hotcues and memory cues.',
  parse: oneOf(['playhead', 'cuePoint']),
  default: DEFAULT_DECK_PREFS.cuePlacement,
  formerKeys: ['cuePlacement']
})
export const TEMPO_READOUT = defineSetting<TempoReadout>('deck.tempoReadout', {
  tab: 'general',
  label: 'BPM and key readout',
  description:
    'Whether the deck shows the current BPM and key, or the amount changed. Hold the layer modifier to switch.',
  parse: oneOf(['absolute', 'relative']),
  default: DEFAULT_DECK_PREFS.tempoReadout,
  formerKeys: ['tempoReadout']
})
export const SNAP_PLAYHEAD = defineSetting('developer.snapPlayhead', {
  tab: 'developer',
  label: 'Snap playhead',
  description:
    'Draw the playhead exactly where the audio engine reports it, instead of easing small corrections. Can look less smooth.',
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
  description: "Draw the track's phrases on each deck's waveforms, and edit them from the PHRASE tab on the edit deck.",
  parse: flag,
  default: false,
  formerKeys: ['showPhrases']
})

/** Deck preferences that hold for every deck at once, kept between sessions. */
export class DeckPrefs {
  quantise = $state(QUANTISE.value)
  loadAtFirstCue = $state(LOAD_AT_FIRST_CUE.value)
  cuePlacement = $state(CUE_PLACEMENT.value)
  snapPlayhead = $state(SNAP_PLAYHEAD.value)
  unlimitedMemoryCues = $state(UNLIMITED_MEMORY_CUES.value)
  showPhrases = $state(SHOW_PHRASES.value)
  tempoReadout = $state(TEMPO_READOUT.value)
  readonly waveform = new WaveformPrefs()

  setQuantise(on: boolean): void {
    this.quantise = on
    QUANTISE.set(on)
  }

  setLoadAtFirstCue(on: boolean): void {
    this.loadAtFirstCue = on
    LOAD_AT_FIRST_CUE.set(on)
  }

  setSnapPlayhead(on: boolean): void {
    this.snapPlayhead = on
    SNAP_PLAYHEAD.set(on)
  }

  setUnlimitedMemoryCues(on: boolean): void {
    this.unlimitedMemoryCues = on
    UNLIMITED_MEMORY_CUES.set(on)
  }

  setShowPhrases(on: boolean): void {
    this.showPhrases = on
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
    this.cuePlacement = placement
    CUE_PLACEMENT.set(placement)
  }

  setTempoReadout(readout: TempoReadout): void {
    this.tempoReadout = readout
    TEMPO_READOUT.set(readout)
  }
}
