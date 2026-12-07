import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { bassSwapKnob, EQ_MAX_BOOST_DB, KNOB_UNITY, knobDecibels } = await import('../src/renderer/src/lib/mix/eq.ts')

describe('eq knob', () => {
  it('is flat at 12 o’clock, a kill fully left and full boost fully right', () => {
    assert.equal(knobDecibels(KNOB_UNITY), 0)
    assert.equal(knobDecibels(0), -Infinity)
    assert.equal(knobDecibels(1), EQ_MAX_BOOST_DB)
  })

  it('cuts along the bass swap’s power curve, so half a swap reads −3 dB', () => {
    assert.equal(Math.round(knobDecibels(bassSwapKnob(0.5))), -3)
  })

  it('shows a bass swap only on the cut side of the knob', () => {
    assert.equal(bassSwapKnob(1), KNOB_UNITY)
    assert.equal(bassSwapKnob(0), 0)
  })
})
