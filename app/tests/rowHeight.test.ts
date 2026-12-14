import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const {
  ROW_HEIGHT_DEFAULT,
  ROW_HEIGHT_MAX,
  ROW_HEIGHT_MIN,
  clampRowHeight,
  parseRowHeight,
  rowFontSize,
  stackedRowHeight
} = await import('../src/renderer/src/lib/browserColumns.ts')

describe('parseRowHeight', () => {
  it('keeps the original 32px rows by default', () => {
    assert.equal(ROW_HEIGHT_DEFAULT, 32)
  })

  it('refuses values that are not numbers', () => {
    assert.equal(parseRowHeight(null), undefined)
    assert.equal(parseRowHeight('tall'), undefined)
    assert.equal(parseRowHeight(NaN), undefined)
  })

  it('reads a stored height, kept to the slider steps', () => {
    assert.equal(parseRowHeight(40), 40)
    assert.equal(parseRowHeight(500), ROW_HEIGHT_MAX)
  })
})

describe('clampRowHeight', () => {
  it('keeps heights inside the slider range', () => {
    assert.equal(clampRowHeight(4), ROW_HEIGHT_MIN)
    assert.equal(clampRowHeight(500), ROW_HEIGHT_MAX)
    assert.equal(clampRowHeight(-Infinity), ROW_HEIGHT_DEFAULT)
  })

  it('rounds to the slider step', () => {
    assert.equal(clampRowHeight(33), 34)
    assert.equal(clampRowHeight(32.9), 32)
  })
})

describe('rowFontSize', () => {
  it('matches the original text size at the default height', () => {
    assert.equal(rowFontSize(ROW_HEIGHT_DEFAULT), 12.5)
  })

  it('grows with the row and stays readable when small', () => {
    assert.ok(rowFontSize(ROW_HEIGHT_MAX) > rowFontSize(ROW_HEIGHT_DEFAULT))
    assert.ok(rowFontSize(ROW_HEIGHT_MIN) >= 10)
    assert.ok(rowFontSize(ROW_HEIGHT_MIN) < rowFontSize(ROW_HEIGHT_DEFAULT))
  })
})

describe('stackedRowHeight', () => {
  it('makes alternative-style rows taller than the chosen height', () => {
    assert.equal(stackedRowHeight(ROW_HEIGHT_DEFAULT), 48)
    assert.equal(stackedRowHeight(ROW_HEIGHT_MIN), 36)
    assert.equal(stackedRowHeight(ROW_HEIGHT_MAX), 84)
  })

  it('clamps the chosen height first', () => {
    assert.equal(stackedRowHeight(1000), stackedRowHeight(ROW_HEIGHT_MAX))
  })
})
