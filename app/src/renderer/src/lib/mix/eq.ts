import { bassLevel } from '../crossfade'

export type EqBand = 'high' | 'mid' | 'low'

export const EQ_BANDS: { id: EqBand; label: string }[] = [
  { id: 'high', label: 'Hi' },
  { id: 'mid', label: 'Mid' },
  { id: 'low', label: 'Low' }
]

/** Where a knob sits on its travel, 0 fully left (a kill) to 1 fully right (full boost). */
export type KnobPosition = number

export const KNOB_UNITY: KnobPosition = 0.5
export const EQ_MAX_BOOST_DB = 6

export type DeckEq = Record<EqBand, KnobPosition>

export const FLAT_EQ: DeckEq = { high: KNOB_UNITY, mid: KNOB_UNITY, low: KNOB_UNITY }

export function clampKnob(position: number): KnobPosition {
  return Math.min(1, Math.max(0, position))
}

/** The low knob of a deck holding `share` of a bass swap, which only ever cuts. */
export function bassSwapKnob(share: number): KnobPosition {
  return clampKnob(share) * KNOB_UNITY
}

export function knobDecibels(position: KnobPosition): number {
  const knob = clampKnob(position)
  if (knob >= KNOB_UNITY) return ((knob - KNOB_UNITY) / (1 - KNOB_UNITY)) * EQ_MAX_BOOST_DB
  const level = bassLevel(knob / KNOB_UNITY)
  return level > 0 ? 20 * Math.log10(level) : -Infinity
}
