import { DEFAULT_PRESETS, parsePresets } from './convertPresets'
import { defineSetting } from './settings'
import type { ConvertPreset } from './types'

const PRESETS = defineSetting('convert.presets', {
  tab: 'convert',
  parse: parsePresets,
  default: DEFAULT_PRESETS,
  formerKeys: ['convertPresets']
})

export function loadPresets(): ConvertPreset[] {
  return PRESETS.value
}

export function savePresets(presets: ConvertPreset[]): void {
  PRESETS.set(presets)
}
