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
                analysisSettings: '{"auto":false,"key":true}',
                retiredFeature: 'on'
              }
            : {}
      }),
      replacePersisted: (_file: string, values: Record<string, unknown>) => saved.push(structuredClone(values)),
      writePersisted: () => {}
    }
  }
})

const { defineSetting, flag, formerField, numberIn } = await import('../src/renderer/src/lib/settings.ts')

describe('upgrading a settings file of strings', () => {
  it('renames keys, splits bundles, stores typed values, drops defaults, and keeps unknown keys', async () => {
    const quantise = defineSetting('deck.quantise', {
      tab: 'general',
      parse: flag,
      default: true,
      formerKeys: ['quantise']
    })
    defineSetting('developer.snapPlayhead', {
      tab: 'developer',
      parse: flag,
      default: false,
      formerKeys: ['snapPlayhead']
    })
    defineSetting('theme.accentColor', {
      tab: 'theme',
      parse: (raw) => (typeof raw === 'string' ? raw : undefined),
      default: '#00aaff',
      formerKeys: ['accentColor']
    })
    const quality = defineSetting('waveform.rgbQuality', {
      tab: 'display',
      parse: numberIn(0, 100),
      default: 30,
      formerKeys: ['waveQualityRgb', 'waveQuality']
    })
    defineSetting('keyboard.shortcuts', {
      tab: 'keyboard',
      parse: (raw) => (raw && typeof raw === 'object' ? raw : undefined),
      default: {},
      formerKeys: ['keybinds']
    })
    const auto = defineSetting('analysis.auto', {
      tab: 'analysis',
      parse: flag,
      default: true,
      formerKeys: [formerField('analysisSettings', 'auto', flag)]
    })
    defineSetting('analysis.key', {
      tab: 'analysis',
      parse: flag,
      default: true,
      formerKeys: [formerField('analysisSettings', 'key', flag)]
    })
    await Promise.resolve()

    assert.equal(quantise.value, false)
    assert.equal(quality.value, 40)
    assert.equal(auto.value, false)
    assert.deepEqual(saved.at(-1), {
      'deck.quantise': false,
      'waveform.rgbQuality': 40,
      'analysis.auto': false,
      'keyboard.shortcuts': { play: ['Space'] },
      retiredFeature: 'on'
    })
  })

  it('saves values that arrive wrapped in a proxy, as Svelte state does', async () => {
    const presets = defineSetting('convert.presets', {
      tab: 'convert',
      label: 'Formats',
      description: 'Formats.',
      parse: (raw) => (Array.isArray(raw) ? raw : undefined),
      default: []
    })
    presets.set(new Proxy([{ format: 'mp3', bitrate: 320 }], {}))
    await Promise.resolve()
    assert.deepEqual(saved.at(-1)?.['convert.presets'], [{ format: 'mp3', bitrate: 320 }])
  })
})
