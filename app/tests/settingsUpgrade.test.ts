import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const saved: Record<string, unknown>[] = []
Object.assign(globalThis, {
  window: {
    api: {
      loadPersisted: (file: string) => ({
        exists: true,
        values:
          file === 'settings'
            ? {
                quantise: '0',
                snapPlayhead: '0',
                accentColor: '#00aaff',
                waveQuality: '40',
                keybinds: '{"play":["Space"]}',
                retiredFeature: 'on'
              }
            : {}
      }),
      replacePersisted: (_file: string, values: Record<string, unknown>) => saved.push(values),
      writePersisted: () => {}
    }
  }
})

const { defineSetting, flag, numberIn } = await import('../src/renderer/src/lib/settings.ts')

describe('upgrading a settings file of strings', () => {
  it('stores typed values, drops defaults, moves former keys, and keeps unknown keys', async () => {
    const quantise = defineSetting('quantise', { tab: 'general', parse: flag, default: true })
    defineSetting('snapPlayhead', { tab: 'developer', parse: flag, default: false })
    defineSetting('accentColor', {
      tab: 'theme',
      parse: (raw) => (typeof raw === 'string' ? raw : undefined),
      default: '#00aaff'
    })
    const quality = defineSetting('waveQualityRgb', {
      tab: 'display',
      parse: numberIn(0, 100),
      default: 30,
      formerKey: { key: 'waveQuality', parse: numberIn(0, 100) }
    })
    defineSetting('keybinds', {
      tab: 'keyboard',
      parse: (raw) => (raw && typeof raw === 'object' ? raw : undefined),
      default: {}
    })
    await Promise.resolve()

    assert.equal(quantise.value, false)
    assert.equal(quality.value, 40)
    assert.deepEqual(saved.at(-1), {
      quantise: false,
      waveQualityRgb: 40,
      keybinds: { play: ['Space'] },
      retiredFeature: 'on'
    })
  })
})
