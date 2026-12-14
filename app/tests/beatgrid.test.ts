import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { usableBeatgrid } = await import('../src/renderer/src/lib/beat.ts')

const complete = { times: [0, 500, 1000], beats: [1, 2, 3], bpms: [120, 120, 120] }

describe('usableBeatgrid', () => {
  it('keeps a grid with a tempo and a place in the bar for every beat', () => {
    assert.equal(usableBeatgrid(complete), complete)
  })

  it('drops a grid without beats', () => {
    assert.equal(usableBeatgrid(null), null)
    assert.equal(usableBeatgrid({ times: [], beats: [], bpms: [] }), null)
  })

  it('drops a grid with a beat whose tempo is unknown', () => {
    assert.equal(usableBeatgrid({ ...complete, bpms: [120, 0, 120] }), null)
    assert.equal(usableBeatgrid({ ...complete, bpms: [120, NaN, 120] }), null)
    assert.equal(usableBeatgrid({ ...complete, bpms: [120, 120] }), null)
  })

  it('drops a grid with a beat outside the bar', () => {
    assert.equal(usableBeatgrid({ ...complete, beats: [1, 0, 3] }), null)
    assert.equal(usableBeatgrid({ ...complete, beats: [1, 2, 5] }), null)
    assert.equal(usableBeatgrid({ ...complete, beats: [1, 2] }), null)
  })
})

const { snapToGrid } = await import('../src/renderer/src/lib/beat.ts')

describe('snapToGrid', () => {
  it('snaps to the nearest beat', () => {
    assert.equal(snapToGrid(0.7, complete, 1), 0.5)
    assert.equal(snapToGrid(0.8, complete, 1), 1)
  })

  it('snaps to fractions of a beat', () => {
    assert.equal(snapToGrid(0.3, complete, 1 / 2), 0.25)
    assert.equal(snapToGrid(0.69, complete, 1 / 8), 0.6875)
  })

  it('carries the grid on past its last beat', () => {
    assert.equal(snapToGrid(1.6, complete, 1), 1.5)
  })

  it('never snaps before the start of the file', () => {
    const late = { times: [300, 800], beats: [1, 2], bpms: [120, 120] }
    assert.equal(snapToGrid(0.01, late, 1), 0.3)
    assert.equal(snapToGrid(0.01, late, 1 / 2), 0.05)
  })

  it('leaves the time alone without a grid', () => {
    assert.equal(snapToGrid(0.37, null, 1), 0.37)
  })
})
