import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

let sendFileChange: (values: Record<string, unknown>) => void = () => {}
const saved: Record<string, unknown>[] = []
Object.assign(globalThis, {
  window: {
    api: {
      loadPersisted: (file: string) => ({
        exists: true,
        values: file === 'settings' ? { 'deck.quantise': false, 'mix.curve': 'smooth' } : {}
      }),
      replacePersisted: (_file: string, values: Record<string, unknown>) => saved.push(values),
      writePersisted: () => {},
      onSettingsFileChanged: (listener: typeof sendFileChange) => (sendFileChange = listener)
    }
  }
})

const { defineSetting, flag, oneOf } = await import('../src/renderer/src/lib/settings.ts')

const quantise = defineSetting('deck.quantise', {
  tab: 'general',
  label: '',
  description: '',
  parse: flag,
  default: true
})
const curve = defineSetting('mix.curve', {
  tab: 'mix',
  label: '',
  description: '',
  parse: oneOf(['smooth', 'normal']),
  default: 'normal'
})
const shortcuts = defineSetting<Record<string, string[]>>('keyboard.shortcuts', {
  tab: 'keyboard',
  label: '',
  description: '',
  parse: (raw) => (raw && typeof raw === 'object' ? { ...(raw as Record<string, string[]>) } : undefined),
  default: {}
})

describe('a changed settings file', () => {
  it('reaches every setting, and a removed key goes back to its default, without saving again', async () => {
    sendFileChange({ 'mix.curve': 'normal', 'keyboard.shortcuts': { play: ['Enter'] } })
    assert.equal(quantise.value, true)
    assert.equal(curve.value, 'normal')
    assert.deepEqual(shortcuts.value, { play: ['Enter'] })
    await Promise.resolve()
    assert.deepEqual(saved, [])
  })

  it('keeps an object value the same object until it changes', () => {
    assert.equal(shortcuts.value, shortcuts.value)
  })
})
