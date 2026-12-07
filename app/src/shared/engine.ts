/**
 * Decks the native engine mixes. The renderer hands them out: players take them from 0 upwards and
 * the browser preview always has the last one, so raising this adds decks without moving any.
 * Four covers Edit's deck, Mix's two and the preview.
 */
export const ENGINE_DECKS = 4

/** Each isolator band's level, linear: 0 kills it, 1 leaves it as it is, up to +6 dB. */
export type BandGains = { low: number; mid: number; high: number }

/** An output the engine can play through. `id` finds it again; `name` labels it even when it is unplugged. */
export type OutputDevice = { id: string; name: string }

const OUTPUT_DEVICE_SETTING = 'outputDevice'

/** The output chosen in settings. Null is the system default. */
export function savedOutputDevice(readSetting: (key: string) => string | null | undefined): OutputDevice | null {
  try {
    const saved: unknown = JSON.parse(readSetting(OUTPUT_DEVICE_SETTING) ?? 'null')
    const device = saved as Partial<OutputDevice> | null
    return typeof device?.id === 'string' && typeof device.name === 'string'
      ? { id: device.id, name: device.name }
      : null
  } catch {
    return null
  }
}

export function saveOutputDevice(
  writeSetting: (key: string, value: string) => void,
  device: OutputDevice | null
): void {
  writeSetting(OUTPUT_DEVICE_SETTING, JSON.stringify(device))
}

/** Slowest and fastest a deck plays, as a multiple of the file's speed (the engine clamps to these). */
export const MIN_TEMPO = 0.5
export const MAX_TEMPO = 2

/** Furthest a deck's key can move either way, in semitones. */
export const MAX_KEY_SHIFT = 12
