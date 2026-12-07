import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { parseJsonc, sameJson, withTopLevelValues } = await import('../src/shared/jsonc.ts')

describe('parseJsonc', () => {
  it('allows comments and trailing commas', () => {
    const { value, problems } = parseJsonc('{\n  // why\n  "a": 1,\n}')
    assert.deepEqual(value, { a: 1 })
    assert.deepEqual(problems, [])
  })

  it('reports where the text is broken', () => {
    const { problems } = parseJsonc('{ "a": 1 "b": 2 }')
    assert.equal(problems[0].message, 'Expected a comma')
    assert.equal(problems[0].from, 9)
  })
})

describe('withTopLevelValues', () => {
  const text = '{\n  // keep me\n  "a": 1,\n  "c": 3\n}\n'

  it('changes values and keeps comments', () => {
    assert.equal(withTopLevelValues(text, { a: 2, c: 3 }), '{\n  // keep me\n  "a": 2,\n  "c": 3\n}\n')
  })

  it('removes keys that are gone', () => {
    assert.equal(withTopLevelValues(text, { a: 1 }), '{\n  // keep me\n  "a": 1\n}\n')
  })

  it('inserts a new key in the order given', () => {
    assert.equal(
      withTopLevelValues(text, { a: 1, b: true, c: 3 }),
      '{\n  // keep me\n  "a": 1,\n  "b": true,\n  "c": 3\n}\n'
    )
  })

  it('starts an empty file', () => {
    assert.deepEqual(parseJsonc(withTopLevelValues('', { a: [1] })).value, { a: [1] })
  })
})

describe('sameJson', () => {
  it('ignores the order of object keys but not of list items', () => {
    assert.ok(sameJson({ a: 1, b: { c: [1, 2], d: 2 } }, { b: { d: 2, c: [1, 2] }, a: 1 }))
    assert.ok(!sameJson([1, 2], [2, 1]))
  })
})
