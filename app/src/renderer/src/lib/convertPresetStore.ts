import { DEFAULT_PRESETS, parsePresets } from './convertPresets'
import { defineSetting } from './settings'
import type { ConvertPreset } from './types'

const PRESETS = defineSetting('convertPresets', { tab: 'convert', parse: parsePresets, default: DEFAULT_PRESETS })

export function loadPresets(): ConvertPreset[] {
  return PRESETS.value
}

export function savePresets(presets: ConvertPreset[]): void {
  PRESETS.set(presets)
}
