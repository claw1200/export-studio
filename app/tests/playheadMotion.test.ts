import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PlayheadView, ShownPlayhead, Sweep } from '../src/renderer/src/lib/deck/playheadMotion.ts'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { nextPlayheadMove, sweptPlayheadAt, sweptWindowStart } =
  await import('../src/renderer/src/lib/deck/playheadMotion.ts')

const RESTING_AT = 0.5
const SLIDES_BACK_AT = 0.9
const CONTINUE = { kind: 'continue' }
const PLACE_AT_REST = { kind: 'place', to: RESTING_AT }

function sweepOf(playheadShare: number, visibleSpan = 10): Sweep {
  return {
    from: 100,
    playheadFrom: RESTING_AT,
    visibleSpan,
    motion: { restingAt: RESTING_AT, slidesBackAt: SLIDES_BACK_AT, playheadShare }
  }
}

function shownAt(position: number, sweep: Sweep, slideOffset = 0): ShownPlayhead {
  return { sweep, position, slideOffset }
}

function moveTo(position: number, shown: ShownPlayhead, changes: Partial<PlayheadView> = {}): unknown {
  const view = { position, visibleSpan: shown.sweep.visibleSpan, scrubbing: false, ...changes }
  return nextPlayheadMove(shown, view, shown.sweep.motion)
}

describe('a sweep', () => {
  it('moves only the waveform at a share of 0', () => {
    assert.equal(sweptPlayheadAt(sweepOf(0), 103), RESTING_AT)
    assert.equal(sweptWindowStart(sweepOf(0), 103), 98)
  })

  it('moves only the playhead at a share of 1', () => {
    assert.equal(sweptPlayheadAt(sweepOf(1), 103), 0.8)
    assert.equal(sweptWindowStart(sweepOf(1), 103), 95)
  })

  it('splits the motion in proportion', () => {
    assert.equal(sweptPlayheadAt(sweepOf(0.25), 104), 0.6)
    assert.equal(sweptWindowStart(sweepOf(0.25), 104), 98)
  })
})

describe('nextPlayheadMove', () => {
  for (const playheadShare of [0.05, 0.25, 0.5, 1]) {
    for (const visibleSpan of [0.5, 10, 40]) {
      it(`returns at the same place with a share of ${playheadShare} and ${visibleSpan}s visible`, () => {
        const sweep = sweepOf(playheadShare, visibleSpan)
        const positionWithPlayheadAt = (at: number): number =>
          sweep.from + ((at - RESTING_AT) * visibleSpan) / playheadShare
        const before = positionWithPlayheadAt(SLIDES_BACK_AT - 0.001)
        const after = positionWithPlayheadAt(SLIDES_BACK_AT + 0.001)
        assert.deepEqual(moveTo(before, shownAt(before, sweep)), CONTINUE)
        assert.deepEqual(moveTo(after, shownAt(before, sweep)), { kind: 'slide', to: RESTING_AT })
      })
    }
  }

  it('never returns while only the waveform moves', () => {
    assert.deepEqual(moveTo(5000.01, shownAt(5000, sweepOf(0))), CONTINUE)
  })

  it('continues when a loop returns to a visible spot', () => {
    assert.deepEqual(moveTo(100, shownAt(103, sweepOf(1))), CONTINUE)
  })

  it('rests after a seek out of view, whatever the share', () => {
    for (const playheadShare of [0, 0.05, 1]) {
      assert.deepEqual(moveTo(50, shownAt(101, sweepOf(playheadShare))), PLACE_AT_REST)
      assert.deepEqual(moveTo(200, shownAt(101, sweepOf(playheadShare))), PLACE_AT_REST)
    }
  })

  for (const change of [{ playheadShare: 0 }, { restingAt: 0.1 }, { slidesBackAt: 0.7 }]) {
    it(`rests when the motion changes to ${JSON.stringify(change)}`, () => {
      const view = { position: 103, visibleSpan: 10, scrubbing: false }
      const shown = shownAt(103, sweepOf(1))
      const motion = { ...shown.sweep.motion, ...change }
      assert.deepEqual(nextPlayheadMove(shown, view, motion), { kind: 'place', to: motion.restingAt })
    })
  }

  it('holds the playhead where it is shown while scrubbing or zooming', () => {
    const midSlide = shownAt(101, sweepOf(1), 0.2)
    const held = { kind: 'place', to: sweptPlayheadAt(midSlide.sweep, 101) + 0.2 }
    assert.deepEqual(moveTo(140, midSlide, { scrubbing: true }), held)
    assert.deepEqual(moveTo(101, midSlide, { visibleSpan: 4 }), held)
  })
})
