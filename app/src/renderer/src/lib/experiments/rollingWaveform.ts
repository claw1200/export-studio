import { PLAYHEAD_PLACES, type PlayheadMotion, type PlayheadPlace } from '../deck/playheadMotion'
import type { Percent } from '../deck/stored'
import { defineSetting, flag, oneOf, wholeNumberIn } from '../settings'

export const ROLLING_WAVEFORM = defineSetting('experiments.rollingWaveform', {
  tab: 'experiments',
  label: 'Rolling waveform',
  description: 'The playhead moves across the waveform, then slides back.',
  parse: flag,
  default: false
})

export const PLAYHEAD_MOVEMENT = defineSetting<Percent>('experiments.rollingWaveformPlayheadMovement', {
  tab: 'experiments',
  label: 'Playhead movement',
  description: 'At 0% only the waveform moves. At 100% only the playhead does.',
  parse: wholeNumberIn(0, 100),
  default: 100,
  formerKeys: ['waveform.playheadMovement']
})

export const PLAYHEAD_RETURN = defineSetting<PlayheadPlace>('experiments.rollingWaveformPlayheadReturn', {
  tab: 'experiments',
  label: 'Playhead returns to',
  description: 'Further left shows more of what is coming up.',
  parse: oneOf(Object.keys(PLAYHEAD_PLACES) as PlayheadPlace[]),
  default: 'leftEdge'
})

export function rollingPlayheadMotion(): PlayheadMotion {
  return { restingAt: PLAYHEAD_PLACES[PLAYHEAD_RETURN.value], playheadShare: PLAYHEAD_MOVEMENT.value / 100 }
}
