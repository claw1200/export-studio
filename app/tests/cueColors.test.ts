import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cueColor, HOT_CUE_DEFAULT, MEMORY_CUE_DEFAULT } from '../src/renderer/src/lib/format.ts'
import type { Cue } from '../src/renderer/src/lib/types.ts'

const hotCue: Cue = {
  id: 'cue',
  kind: 'hot',
  slot: 1,
  start: 1000,
  end: null,
  color: null,
  colorIndex: null,
  comment: '',
  shownColor: '#ff376f'
}

describe('cueColor', () => {
  it('draws a hot cue in the colour the library resolved for it', () => {
    assert.equal(cueColor(hotCue), '#ff376f')
  })

  it('falls back to the hot cue default when the library resolved none', () => {
    assert.equal(cueColor({ ...hotCue, shownColor: null }), HOT_CUE_DEFAULT)
    assert.equal(cueColor({ ...hotCue, shownColor: undefined }), HOT_CUE_DEFAULT)
  })

  it('draws a memory cue in its track colour, not a hot cue colour', () => {
    const memoryCue: Cue = { ...hotCue, kind: 'memory', slot: 0 }
    assert.equal(cueColor(memoryCue), MEMORY_CUE_DEFAULT)
  })
})
