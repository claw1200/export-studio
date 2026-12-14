import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { defineSetting, flag, numberIn, oneOf, parseOrUpgradeString, settingsInFileOrder } =
  await import('../src/renderer/src/lib/settings.ts')

describe('setting parsers', () => {
  it('accept only values of their type', () => {
    assert.equal(flag(true), true)
    assert.equal(flag('true'), undefined)
    assert.equal(oneOf(['a', 'b'])('b'), 'b')
    assert.equal(oneOf(['a', 'b'])('c'), undefined)
    assert.equal(numberIn(0, 10)(20), 10)
    assert.equal(numberIn(0, 10)('5'), undefined)
  })
})

describe('parseOrUpgradeString', () => {
  it('reads the strings earlier versions saved', () => {
    assert.equal(parseOrUpgradeString(flag, '1'), true)
    assert.equal(parseOrUpgradeString(flag, '0'), false)
    assert.equal(parseOrUpgradeString(flag, 'false'), false)
    assert.equal(parseOrUpgradeString(numberIn(0, 1), '0.25'), 0.25)
    assert.deepEqual(
      parseOrUpgradeString((raw) => (Array.isArray(raw) ? raw : undefined), '["x"]'),
      ['x']
    )
  })

  it('keeps choices whose ids look like numbers', () => {
    assert.equal(parseOrUpgradeString(oneOf(['off', '-3']), '-3'), '-3')
  })

  it('refuses strings that do not hold the type', () => {
    assert.equal(parseOrUpgradeString(flag, 'yes'), undefined)
  })
})

describe('Setting', () => {
  it('reads the default until set, and forgets a value equal to the default', () => {
    const volume = defineSetting('test.level', { tab: 'general', parse: numberIn(0, 1), default: 0.5 })
    assert.equal(volume.value, 0.5)
    volume.set(0.8)
    assert.equal(volume.value, 0.8)
    volume.reset()
    assert.equal(volume.value, 0.5)
  })
})

describe('settingsInFileOrder', () => {
  it('orders defined settings by tab, and puts keys no setting claims last, A–Z', () => {
    defineSetting('test.developer', { tab: 'developer', parse: flag, default: false })
    defineSetting('test.general', { tab: 'general', parse: flag, default: false })
    const values = new Map<string, unknown>([
      ['zeta', 1],
      ['test.developer', true],
      ['alpha', 2],
      ['test.general', true]
    ])
    assert.deepEqual(Object.keys(settingsInFileOrder(values)), ['test.general', 'test.developer', 'alpha', 'zeta'])
  })
})
