export type PersistedFile = 'settings' | 'state'

/** `exists` is false until the file has been written. */
export type PersistedSnapshot = { exists: boolean; values: Record<string, unknown> }

/** What the app was last doing, rather than a preference, so they live in state.json and not settings.json. */
const APP_STATE_KEYS: ReadonlySet<string> = new Set([
  'mode',
  'inspectorOpen',
  'sidebarWidth',
  'inspectorWidth',
  'mix.sidebarWidth',
  'mix.inspectorWidth',
  'browserColumns',
  'views',
  'viewsSeeded',
  'viewsIntroduced',
  'cuePalette',
  'waveformMode',
  'waveformZoom',
  'volume',
  'muted',
  'masterTempo',
  'gridLink',
  'crossfader',
  'swapBass',
  'window.bounds'
])

export function splitOutAppState<T>(values: Record<string, T>): {
  settings: Record<string, T>
  state: Record<string, T>
} {
  const settings: Record<string, T> = {}
  const state: Record<string, T> = {}
  for (const [key, value] of Object.entries(values)) {
    if (APP_STATE_KEYS.has(key)) state[key] = value
    else settings[key] = value
  }
  return { settings, state }
}
