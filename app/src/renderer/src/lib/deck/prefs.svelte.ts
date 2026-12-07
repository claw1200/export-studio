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

const QUANTISE = defineSetting('quantise', { tab: 'general', parse: flag, default: DEFAULT_DECK_PREFS.quantise })
const LOAD_AT_FIRST_CUE = defineSetting('loadAtFirstCue', {
  tab: 'general',
  parse: flag,
  default: DEFAULT_DECK_PREFS.loadAtFirstCue
})
const CUE_PLACEMENT = defineSetting<CuePlacement>('cuePlacement', {
  tab: 'general',
  parse: oneOf(['playhead', 'cuePoint']),
  default: DEFAULT_DECK_PREFS.cuePlacement
})
const TEMPO_READOUT = defineSetting<TempoReadout>('tempoReadout', {
  tab: 'general',
  parse: oneOf(['absolute', 'relative']),
  default: DEFAULT_DECK_PREFS.tempoReadout
})
const SNAP_PLAYHEAD = defineSetting('snapPlayhead', { tab: 'developer', parse: flag, default: false })
const UNLIMITED_MEMORY_CUES = defineSetting('unlimitedMemoryCues', { tab: 'developer', parse: flag, default: false })
const SHOW_PHRASES = defineSetting('showPhrases', { tab: 'developer', parse: flag, default: false })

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
