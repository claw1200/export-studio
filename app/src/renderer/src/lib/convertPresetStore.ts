import { DEFAULT_PRESETS, parsePresets } from './convertPresets'
import { defineSetting } from './settings'
import type { ConvertPreset } from './types'

export const CONVERT_PRESETS = defineSetting('convert.presets', {
  tab: 'convert',
  label: 'Formats',
  description:
    'The formats listed under Convert file type in the track menu. Lossless formats take a bitDepth and sampleRate, lossy ones a bitrate.',
  parse: parsePresets,
  default: DEFAULT_PRESETS,
  formerKeys: ['convertPresets']
})

export function loadPresets(): ConvertPreset[] {
  return CONVERT_PRESETS.value
}

export function savePresets(presets: ConvertPreset[]): void {
  CONVERT_PRESETS.set(presets)
}
