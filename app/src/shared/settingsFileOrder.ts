const KEYS_BY_SETTINGS_TAB = {
  general: [
    'doubleClickToLoad',
    'quantise',
    'loadAtFirstCue',
    'cuePlacement',
    'tempoReadout',
    'normalisation',
    'outputDevice'
  ],
  display: [
    'browserTrackStyle',
    'browserRowHeight',
    'hardwareGreen',
    'hideStreaming',
    'hidePresetTracks',
    'playheadPlacement',
    'waveQualityRgb',
    'waveQuality3band',
    'fallBlocksPerQuality'
  ],
  theme: ['accentColor', 'waveformCustomRgbColors', 'waveformRgbGradient', 'waveformBandStyle'],
  mix: ['mix.mixerLayout', 'mix.curve', 'mix.swapTiming', 'mix.keyHighlight', 'mix.autoMaster'],
  analysis: ['analysisSettings', 'importArtwork'],
  convert: ['convertPresets'],
  database: ['writeFileTags'],
  keyboard: ['layerModifier', 'keybinds'],
  developer: [
    'devOptions',
    'snapPlayhead',
    'unlimitedMemoryCues',
    'showPhrases',
    'waveHeightScaleDetail',
    'waveHeightScaleOverview'
  ]
} as const

const FILE_ORDER: readonly string[] = Object.values(KEYS_BY_SETTINGS_TAB).flat()

export function inSettingsFileOrder<T>(settings: Record<string, T>): Record<string, T> {
  const listed = FILE_ORDER.filter((key) => key in settings)
  const unlisted = Object.keys(settings)
    .filter((key) => !FILE_ORDER.includes(key))
    .sort()
  return Object.fromEntries([...listed, ...unlisted].map((key) => [key, settings[key]]))
}
