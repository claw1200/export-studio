import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { kindOfLabel, writtenLabel, PHRASE_KINDS } = await import('../src/renderer/src/lib/phraseKinds.ts')

describe('phrase kinds', () => {
  it('reads every kind back from the label it is written with', () => {
    for (const { kind } of PHRASE_KINDS) assert.equal(kindOfLabel(writtenLabel(kind)), kind)
  })

  it('reads rekordbox variants and other moods as the nearest kind', () => {
    assert.equal(kindOfLabel('CHORUS 2'), 'drop')
    assert.equal(kindOfLabel('UP 3'), 'build')
    assert.equal(kindOfLabel('VERSE 4'), 'build')
    assert.equal(kindOfLabel('BRIDGE'), 'breakdown')
  })
})
