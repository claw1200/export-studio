import { defineSetting, flag } from '../settings'

export const PHRASE_EDITING = defineSetting('experiments.phraseEditing', {
  tab: 'experiments',
  label: 'Phrase editing',
  description: 'Show phrases on the waveforms, and edit them on the deck.',
  parse: flag,
  default: false,
  formerKeys: ['developer.showPhrases', 'showPhrases']
})
