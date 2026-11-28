import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { describeRule } = await import('../src/renderer/src/lib/cueStyle.ts')
type CueRule = import('../src/preload/autoCue').CueRule

const rule = (fields: Partial<CueRule>): CueRule => ({
  kind: 'drop',
  which: 'every',
  barsFromStart: 0,
  thenEvery: null,
  ...fields
})

describe('describeRule', () => {
  it('names the sections a rule counts from', () => {
    assert.equal(describeRule(rule({})), 'At the start of every drop')
    assert.equal(describeRule(rule({ which: { nth: 1 }, barsFromStart: -16 })), '16 bars before the first drop')
    assert.equal(
      describeRule(rule({ kind: 'breakdown', which: 'last', barsFromStart: 8 })),
      '8 bars into the last breakdown'
    )
  })

  it('says when a rule cues again through the section', () => {
    assert.equal(
      describeRule(rule({ kind: null, thenEvery: 32 })),
      'At the start of every section, then every 32 bars through each'
    )
    assert.equal(
      describeRule(rule({ which: { nth: 2 }, thenEvery: 16 })),
      'At the start of the second drop, then every 16 bars through it'
    )
  })
})
