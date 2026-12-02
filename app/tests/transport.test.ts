import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { beatJump, cueToStore, stepBeatJumpSize } = await import('../src/renderer/src/lib/deck/transport.ts')

describe('cueToStore', () => {
  it('stores a plain cue without a loop', () => {
    assert.deepEqual(cueToStore(12.5, null), { start: 12.5, end: null })
  })

  it('stores the loop while one plays, wherever the cue is set', () => {
    const loop = { start: 10, end: 14, active: true }
    assert.deepEqual(cueToStore(10, loop), { start: 10, end: 14 })
    assert.deepEqual(cueToStore(12.3, loop), { start: 10, end: 14 })
  })

  it('stores an exited loop only when set at its in point', () => {
    const loop = { start: 10, end: 14, active: false }
    assert.deepEqual(cueToStore(10.0004, loop), { start: 10, end: 14 })
    assert.deepEqual(cueToStore(12.3, loop), { start: 12.3, end: null })
  })

  it('ignores a loop with no length', () => {
    assert.deepEqual(cueToStore(10, { start: 10, end: 10, active: true }), { start: 10, end: null })
  })
})

describe('beatJump', () => {
  // 120 BPM for four beats, then 60 BPM.
  const grid = {
    times: [1000, 1500, 2000, 2500, 3000, 4000],
    beats: [1, 2, 3, 4, 1, 2],
    bpms: [120, 120, 120, 120, 60, 60]
  }

  it('moves whole beats along the grid, keeping the phase', () => {
    assert.equal(beatJump(1.25, 2, grid, 0), 2.25)
    assert.equal(beatJump(2.25, -2, grid, 0), 1.25)
  })

  it('follows a tempo change inside the jump', () => {
    assert.equal(beatJump(2.5, 2, grid, 0), 4)
  })

  it('carries on at the edge tempo past either end of the grid', () => {
    assert.equal(beatJump(4, 2, grid, 0), 6)
    assert.equal(beatJump(1, -1, grid, 0), 0.5)
  })

  it('falls back to the track BPM without a grid, and refuses without a tempo', () => {
    assert.equal(beatJump(10, 4, null, 120), 12)
    assert.equal(beatJump(10, 4, null, 0), null)
  })
})

describe('stepBeatJumpSize', () => {
  it('steps through the sizes and stops at either end', () => {
    assert.equal(stepBeatJumpSize(16, 1), 32)
    assert.equal(stepBeatJumpSize(16, -2), 4)
    assert.equal(stepBeatJumpSize(64, 3), 64)
    assert.equal(stepBeatJumpSize(1, -1), 1)
  })
})
