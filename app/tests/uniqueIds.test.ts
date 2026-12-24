import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { requireUniqueIds } from '../src/shared/uniqueIds.ts'

describe('requireUniqueIds', () => {
  it('accepts distinct ids', () => {
    assert.doesNotThrow(() => requireUniqueIds('plugin', ['notes', 'stems']))
  })

  it('names the kind and the repeated id', () => {
    assert.throws(() => requireUniqueIds('plugin', ['notes', 'stems', 'notes']), /Duplicate plugin id: notes/)
  })
})
