import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const { defineSetting, flag, numberIn, oneOf } = await import('../src/renderer/src/lib/settings.ts')
const { completionsAt, settingAt, settingsFileProblems } = await import('../src/renderer/src/lib/settingsFile.ts')

defineSetting('deck.quantise', {
  tab: 'general',
  label: 'Quantise',
  description: 'Snap to the beat.',
  parse: flag,
  default: true
})
defineSetting('mix.curve', {
  tab: 'mix',
  label: 'Crossfader curve',
  description: 'How quickly a deck fades.',
  parse: oneOf(['smooth', 'normal']),
  default: 'normal'
})
defineSetting('browser.rowHeight', {
  tab: 'display',
  label: 'Track height',
  description: 'Height of each track.',
  parse: numberIn(24, 56),
  default: 32
})

describe('settingsFileProblems', () => {
  it('flags unknown keys, values a setting cannot hold, and values read differently', () => {
    const text = '{\n  "deck.quantise": "yes",\n  "browser.rowHeight": 90,\n  "nope": 1,\n  "mix.curve": "smooth"\n}'
    const problems = settingsFileProblems(text).map(({ severity, message }) => [severity, message.split('.')[0]])
    assert.deepEqual(problems, [
      ['warning', 'Invalid value, using the default'],
      ['warning', 'Read as 56'],
      ['warning', 'Unknown setting will be ignored']
    ])
  })

  it('accepts an object whose keys are in a different order from how the setting reads them', () => {
    defineSetting('keyboard.shortcuts', {
      tab: 'keyboard',
      label: 'Keyboard shortcuts',
      description: 'Changed shortcuts.',
      parse: (raw) =>
        raw && typeof raw === 'object' ? { b: (raw as { b: unknown }).b, a: (raw as { a: unknown }).a } : undefined,
      default: {}
    })
    assert.deepEqual(settingsFileProblems('{ "keyboard.shortcuts": { "a": [], "b": ["Enter"] } }'), [])
  })

  it('reports syntax as errors', () => {
    assert.equal(settingsFileProblems('{ "deck.quantise": }')[0].severity, 'error')
  })
})

describe('settingAt', () => {
  it('finds the setting under the cursor, on its key or its value', () => {
    const text = '{ "mix.curve": "smooth" }'
    assert.equal(settingAt(text, text.indexOf('mix'))?.key, 'mix.curve')
    assert.equal(settingAt(text, text.indexOf('smooth'))?.key, 'mix.curve')
  })
})

describe('completionsAt', () => {
  it('offers the settings not already in the file where a name is typed', () => {
    const text = '{\n  "mix.curve": "smooth",\n  ""\n}'
    const labels = completionsAt(text, text.lastIndexOf('"')).map((c) => c.label)
    assert.ok(labels.includes('"deck.quantise"'))
    assert.ok(!labels.includes('"mix.curve"'))
  })

  it("offers a setting's choices where its value is typed", () => {
    const text = '{ "mix.curve": "" }'
    const labels = completionsAt(text, text.lastIndexOf('"')).map((c) => c.label)
    assert.deepEqual(labels, ['"smooth"', '"normal"'])
  })
})
