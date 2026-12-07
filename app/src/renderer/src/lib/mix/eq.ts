import type { BandGains } from '../../../../shared/engine'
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

/** How close to 12 o'clock snaps to it, so flat is easy to find by hand. */
export const KNOB_UNITY_SNAP = 0.02

export function knobWithDetent(position: number): KnobPosition {
  const knob = clampKnob(position)
  return Math.abs(knob - KNOB_UNITY) < KNOB_UNITY_SNAP ? KNOB_UNITY : knob
}

/** The low knob of a deck holding `share` of a bass swap, which only ever cuts. */
export function bassSwapKnob(share: number): KnobPosition {
  return clampKnob(share) * KNOB_UNITY
}

/** Cuts along the bass swap's power curve, so a knob shows a swap's level exactly; boosts evenly in dB. */
export function knobGain(position: KnobPosition): number {
  const knob = clampKnob(position)
  if (knob < KNOB_UNITY) return bassLevel(knob / KNOB_UNITY)
  return 10 ** ((((knob - KNOB_UNITY) / (1 - KNOB_UNITY)) * EQ_MAX_BOOST_DB) / 20)
}

export function knobDecibels(position: KnobPosition): number {
  return 20 * Math.log10(knobGain(position))
}

export function bandGains(eq: DeckEq): BandGains {
  return { low: knobGain(eq.low), mid: knobGain(eq.mid), high: knobGain(eq.high) }
}

export function isFlat(eq: DeckEq): boolean {
  return EQ_BANDS.every(({ id }) => eq[id] === KNOB_UNITY)
}
