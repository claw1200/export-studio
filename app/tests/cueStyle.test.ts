import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { describeRule, memorySummary } = await import('../src/renderer/src/lib/cueStyle.ts')
type CueRule = import('../src/preload/autoCue').CueRule
type SectionStart = import('../src/preload/autoCue').SectionStart

const rule = (fields: Partial<CueRule>): CueRule => ({
  kind: 'drop',
  counting: 'runStarts',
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

  it('names single phrases apart from runs of a kind', () => {
    assert.equal(describeRule(rule({ counting: 'everySection' })), 'At the start of every drop phrase')
    assert.equal(describeRule(rule({ kind: null, counting: 'everySection' })), 'At the start of every phrase')
    assert.equal(describeRule(rule({ kind: null })), 'At the start of every section')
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

describe('memorySummary', () => {
  type LearntStart = import('../src/preload/autoCue').LearntStart
  const learnt = (start: Partial<SectionStart>, likelihood: number): LearntStart => ({
    start: { kind: 'drop', after: { section: 'build' }, standsOut: null, ...start },
    cued: 0,
    seen: 0,
    likelihood
  })
  const summary = memorySummary({
    cueLine: 0.4,
    closestCues: 32,
    starts: [
      learnt({}, 0.77),
      learnt({ standsOut: true }, 0.82),
      learnt({ standsOut: false }, 0.59),
      learnt({ after: { section: 'drop' }, standsOut: true }, 0.57),
      learnt({ after: { section: 'drop' }, standsOut: false }, 0.27),
      learnt({ kind: 'build', after: { section: 'breakdown' }, standsOut: false }, 0.1)
    ]
  })

  it('shows only the starts it cues, by kind', () => {
    assert.deepEqual(summary.cued, [
      {
        kind: 'drop',
        places: [
          { label: 'after build', percent: 77 },
          { label: 'after drop · long run', percent: 57 }
        ]
      }
    ])
    assert.deepEqual(summary.notCued, ['build'])
  })

  it('gives the line and spacing it cues by', () => {
    assert.equal(summary.leastPercent, 40)
    assert.equal(summary.barsApart, 8)
  })
})
