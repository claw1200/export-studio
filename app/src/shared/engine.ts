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

export const OUTPUT_DEVICE_SETTING = 'audio.outputDevice'

/** Null is the system default; undefined is not a device at all. */
export function parseOutputDevice(raw: unknown): OutputDevice | null | undefined {
  if (raw === null) return null
  const device = raw as Partial<OutputDevice> | undefined
  return typeof device?.id === 'string' && typeof device.name === 'string'
    ? { id: device.id, name: device.name }
    : undefined
}

/** Slowest and fastest a deck plays, as a multiple of the file's speed (the engine clamps to these). */
export const MIN_TEMPO = 0.5
export const MAX_TEMPO = 2

/** Furthest a deck's key can move either way, in semitones. */
export const MAX_KEY_SHIFT = 12

/** Each is a folder of `resources/metronome` holding `downbeat.wav` and `beat.wav`. */
export const METRONOME_SOUNDS = ['tick', 'beep', 'pulse', 'hi-hat', 'cowbell'] as const
export type MetronomeSound = (typeof METRONOME_SOUNDS)[number]
