import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { inSettingsFileOrder } = await import('../src/shared/settingsFileOrder.ts')

describe('inSettingsFileOrder', () => {
  it('puts settings tabs first, app state after, and unlisted keys last in A–Z order', () => {
    const shuffled = {
      'window.bounds': '{}',
      zeta: '1',
      accentColor: '#fff',
      alpha: '2',
      quantise: '1',
      'mix.curve': 'smooth'
    }
    assert.deepEqual(Object.keys(inSettingsFileOrder(shuffled)), [
      'quantise',
      'accentColor',
      'mix.curve',
      'window.bounds',
      'alpha',
      'zeta'
    ])
  })

  it('keeps every value', () => {
    const settings = { volume: '0.5', unknown: 'x' }
    assert.deepEqual(inSettingsFileOrder(settings), settings)
  })
})
