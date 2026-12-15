import type { PlayheadMotion } from '../deck/playheadMotion'
import type { Percent } from '../deck/stored'
import { defineSetting, flag, wholeNumberIn } from '../settings'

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
  default: 85,
  formerKeys: ['waveform.playheadMovement']
})

export const PLAYHEAD_LEFT_LIMIT = defineSetting<Percent>('experiments.rollingWaveformLeftLimit', {
  tab: 'experiments',
  label: 'Left limit',
  description: 'Where the playhead returns to.',
  parse: wholeNumberIn(5, 45),
  default: 5
})

export const PLAYHEAD_RIGHT_LIMIT = defineSetting<Percent>('experiments.rollingWaveformRightLimit', {
  tab: 'experiments',
  label: 'Right limit',
  description: 'Where the playhead slides back from.',
  parse: wholeNumberIn(55, 95),
  default: 80
})

export function rollingPlayheadMotion(): PlayheadMotion {
  return {
    restingAt: PLAYHEAD_LEFT_LIMIT.value / 100,
    slidesBackAt: PLAYHEAD_RIGHT_LIMIT.value / 100,
    playheadShare: PLAYHEAD_MOVEMENT.value / 100
  }
}
