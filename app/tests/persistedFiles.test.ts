import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { splitOutAppState } = await import('../src/shared/persistedFiles.ts')

describe('splitOutAppState', () => {
  it('moves what the app was doing into state and leaves preferences in settings', () => {
    const { settings, state } = splitOutAppState({
      quantise: '1',
      'window.bounds': '{}',
      views: '[]',
      accentColor: '#fff',
      unknownKey: 'x'
    })
    assert.deepEqual(settings, { quantise: '1', accentColor: '#fff', unknownKey: 'x' })
    assert.deepEqual(state, { 'window.bounds': '{}', views: '[]' })
  })
})
