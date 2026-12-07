import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { bassSwapKnob, EQ_MAX_BOOST_DB, isFlat, KNOB_UNITY, knobDecibels, knobGain, knobWithDetent } =
  await import('../src/renderer/src/lib/mix/eq.ts')

describe('eq knob', () => {
  it('is flat at 12 o’clock, a kill fully left and full boost fully right', () => {
    assert.equal(knobDecibels(KNOB_UNITY), 0)
    assert.equal(knobDecibels(0), -Infinity)
    assert.ok(Math.abs(knobDecibels(1) - EQ_MAX_BOOST_DB) < 1e-9)
  })

  it('cuts along the bass swap’s power curve, so half a swap reads −3 dB', () => {
    assert.equal(Math.round(knobDecibels(bassSwapKnob(0.5))), -3)
  })

  it('shows a bass swap only on the cut side of the knob', () => {
    assert.equal(bassSwapKnob(1), KNOB_UNITY)
    assert.equal(bassSwapKnob(0), 0)
  })

  it('gives the bass swap’s own level on the cut side', async () => {
    const { bassLevel } = await import('../src/renderer/src/lib/crossfade.ts')
    for (const share of [0, 0.25, 0.5, 0.9, 1]) assert.equal(knobGain(bassSwapKnob(share)), bassLevel(share))
  })

  it('snaps to flat near 12 o’clock', () => {
    assert.equal(knobWithDetent(KNOB_UNITY + 0.01), KNOB_UNITY)
    assert.notEqual(knobWithDetent(KNOB_UNITY + 0.05), KNOB_UNITY)
    assert.ok(isFlat({ high: knobWithDetent(0.49), mid: KNOB_UNITY, low: KNOB_UNITY }))
  })
})
