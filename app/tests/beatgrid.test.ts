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
