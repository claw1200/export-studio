import { app } from 'electron'
import { join, sep } from 'path'
import { statSync } from 'fs'
import type { BandGains, MetronomeSound, OutputDevice } from '../../shared/engine'

export interface NativeDeckEvent {
  kind: 'loaded' | 'error'
  deck: number
  loadId: number
  totalFrames: number
  sampleRate: number
  message?: string | null
}

export interface NativeSnapshot {
  positionFrames: number
  totalFrames: number
  generation: number
  sampleRate: number
  playing: boolean
  scrubbing: boolean
  loaded: boolean
  loadId: number
  loopInFrames: number
  loopOutFrames: number
  looping: boolean
  tempo: number
  masterTempo: boolean
}

export interface NativeWave {
  rate: number
  data: Int16Array
  peak: number
  bands?: Uint8Array | null
  bandRate?: number | null
}

export interface NativeEngine {
  readonly sampleRate: number
  /** Null is the system default. Throws, keeping the current output, when the device is gone or cannot run at `sampleRate`. */
  switchOutput(deviceId: string | null): void
  load(deck: number, path: string, request: number): void
  unload(deck: number): void
  play(deck: number): void
  playUnsynced(deck: number): void
  align(deck: number): void
  setBeatgrid(deck: number, timesMs: number[], bpms: number[], placesInBar: number[]): void
  setMetronome(deck: number | null): void
  /** Throws, keeping the sounds it had, when either file cannot be read. */
  setMetronomeSounds(downbeatPath: string, beatPath: string): void
  setMetronomeLevel(gain: number): void
  setSync(master: number, follower: number): void
  clearSync(): void
  pause(deck: number): void
  seek(deck: number, ms: number): void
  stopAt(deck: number, ms: number): void
  scrubBegin(deck: number): void
  scrubTo(deck: number, ms: number, at: number): void
  scrubEnd(deck: number): void
  setLoop(deck: number, inMs: number, outMs: number, enter: boolean): void
  setLooping(deck: number, on: boolean): void
  clearLoop(deck: number): void
  setTempo(deck: number, tempo: number): void
  setMasterTempo(deck: number, on: boolean): void
  setVolume(gain: number): void
  normaliseTo(peakDb: number): void
  stopNormalising(): void
  setDeckGain(deck: number, gain: number): void
  setDeckEq(deck: number, bands: BandGains | null): void
  setKeyShift(deck: number, semitones: number): void
  nudge(deck: number, deltaMs: number): void
  playTogether(decks: number[]): void
  snapshot(deck: number): NativeSnapshot | null
  anySounding(): boolean
  settle(): void
  close(): void
}

export interface NativeGrid {
  times: number[]
  beats: number[]
  bpms: number[]
}

export interface NativeTrackAnalysisOptions {
  grid: boolean
  key: boolean
  sections: boolean
  /** Sections are found on this grid, and no new grid is detected. */
  keptGrid?: NativeGrid | null
  dynamic: boolean
  minBpm: number
  maxBpm: number
  highPrecision: boolean
  roundBpm: boolean
}

export interface NativeTrackAnalysis {
  duration: number
  /** 0 when no grid was found or asked for. */
  bpm: number
  /** Per beat: its number in the bar (1 to 4), tempo × 100, and time in ms. */
  beatNumbers: Uint8Array
  beatTempos: Uint16Array
  beatTimes: Uint32Array
  /** Tonic 0 is C. */
  key?: { tonic: number; minor: boolean } | null
  /** Eight bytes per 1/150 s: peak and RMS of the whole signal, then the low, mid and high bands. */
  waveform: Uint8Array
  /** `firstBeat` indexes the kept grid when one was given, otherwise the beats above. */
  sections: { firstBeat: number; kind: string }[]
}

export interface NativeCuedTrack {
  path: string
  grid: NativeGrid
  /** `kind` is 0 for a memory cue, otherwise the hot cue's slot as rekordbox numbers it. */
  cues: { kind: number; startMs: number }[]
}

export interface NativePlacedCue {
  /** 0 for a memory cue, otherwise the hot cue's slot as rekordbox numbers it. */
  kind: number
  startMs: number
}

export interface NativeLibrary {
  open(path?: string | null): Promise<unknown>
  reload(): Promise<unknown>
  info(): Promise<unknown>
  tracks(): Promise<unknown>
  playlists(): Promise<unknown>
  histories(): Promise<unknown>
  myTags(): Promise<unknown>
  playlistMembers(): Promise<unknown>
  playlistTracks(id: string): Promise<unknown>
  historyTracks(id: string): Promise<unknown>
  trackDetail(id: string): Promise<unknown>
  trackCues(ids: string[]): Promise<unknown>
  mediaResolve(kind: string, id: string, size: string): Promise<unknown>
  cueSetHot(id: string, kind: number, ms: number, endMs: number | null): Promise<unknown>
  cueAddMemory(id: string, ms: number, endMs: number | null): Promise<unknown>
  cuePlaceAuto(id: string, hot: boolean, kinds: number[], startsMs: number[]): Promise<unknown>
  trackSetPhrases(id: string, body: string): Promise<unknown>
  cueClear(ids: string[], memory: boolean, hot: boolean): Promise<unknown>
  cueDelete(id: string, cueId: string): Promise<unknown>
  cueSetColor(id: string, cueId: string, colorIndex: number | null): Promise<unknown>
  onEvent(callback: (event: string, data: string) => void): void
  backupList(): Promise<unknown>
  backupCreate(): Promise<unknown>
  backupDelete(id: string): Promise<unknown>
  backupRestore(id: string): Promise<unknown>
  backupSettings(): Promise<unknown>
  backupSetSettings(auto: boolean | null, keep: number | null, interval: number | null): Promise<unknown>
  dailyBackup(): Promise<unknown>
  trackUpdate(ids: string[], fields: string, writeTags?: boolean): Promise<unknown>
  trackUpdateFromFiles(ids: string[], artistSeparator: string): Promise<unknown>
  trackWriteToFiles(ids: string[]): Promise<unknown>
  trackImport(paths: string[], playlistId: string | null, artwork: boolean, artistSeparator: string): Promise<unknown>
  setWritable(on: boolean): Promise<unknown>
  trackPreviews(ids: string[]): Promise<unknown>
  fileMetadata(path: string, artistSeparator: string): Promise<unknown>
  filesRead(paths: string[], artistSeparator: string): Promise<unknown>
  beatgridSet(id: string, body: string): Promise<unknown>
  trackConvert(ids: string[], preset: string, mode: string): Promise<unknown>
  trackApplyAnalysis(id: string, body: string): Promise<unknown>
  trackRelocate(moves: string): Promise<unknown>
  trackFindMissing(ids: string[], directory: string): Promise<unknown>
  trackInspect(tracks: string): Promise<unknown>
  usbList(): Promise<unknown>
  usbSettings(volume: string): Promise<unknown>
  usbSetSettings(volume: string, settings: unknown): Promise<unknown>
  usbEject(volume: string): Promise<unknown>
  usbFormat(volume: string): Promise<unknown>
  usbPlaylists(volume: string): Promise<unknown>
  usbHistories(volume: string): Promise<unknown>
  usbLibraries(volume: string): Promise<unknown>
  usbSelection(volume: string): Promise<unknown>
  usbTracks(volume: string, playlistId: string | null): Promise<unknown>
  usbHistoryTracks(volume: string, historyId: string): Promise<unknown>
  usbDetail(key: string): Promise<unknown>
  usbMedia(key: string): Promise<unknown>
  usbImportPreview(volume: string, folder: string | null, policy: string | null): Promise<unknown>
  usbImport(volume: string, folder: string | null, policy: string | null, artistSeparator: string): Promise<unknown>
  usbSyncReview(volume: string, playlistIds: string[], convert?: unknown): Promise<unknown>
  usbSync(volume: string, playlistIds: string[], review?: unknown, convert?: unknown): Promise<unknown>
  usbSyncCancel(): void
  usbRecoveryStatus(volume: string): Promise<unknown>
  usbRecover(volume: string): Promise<unknown>
  removeTracks(ids: string[]): Promise<unknown>
  playlistAdd(id: string, trackIds: string[]): Promise<unknown>
  playlistRemove(id: string, trackIds: string[]): Promise<unknown>
  playlistMove(id: string, trackIds: string[], index: number): Promise<unknown>
  playlistTreeMove(id: string, parent: string, index: number): Promise<unknown>
  playlistCreate(name: string, parentId: string | null, folder: boolean, trackIds: string[]): Promise<unknown>
  playlistRename(id: string, name: string): Promise<unknown>
  playlistDelete(id: string): Promise<unknown>
  tagAdd(tagId: string, trackIds: string[]): Promise<unknown>
  tagRemove(tagId: string, trackIds: string[]): Promise<unknown>
}

export interface NativeModule {
  /** A null `deviceId`, or one not connected, opens the system default. */
  AudioEngine: new (decks: number, deviceId: string | null, onEvent: (event: NativeDeckEvent) => void) => NativeEngine
  connectedOutputs(): OutputDevice[]
  RekordboxLibrary: new () => NativeLibrary
  analyse(path: string, bands: boolean, quality: number): Promise<NativeWave | null>
  analyseTrack(path: string, options: NativeTrackAnalysisOptions): Promise<NativeTrackAnalysis>
  /** A cue style, as JSON for `placeCues`, learnt from the tracks' memory cues or, with `hot`, hot cues. */
  learnCueStyle(tracks: NativeCuedTrack[], hot: boolean): Promise<string>
  placeCues(path: string, grid: NativeGrid, style: string): Promise<NativePlacedCue[]>
  setAnalysisRaisePriority(on: boolean): void
}

/** A file in resources/, which electron-builder unpacks from the asar so native code can open it. */
function unpackedResource(...segments: string[]): string {
  return join(app.getAppPath(), 'resources', ...segments).replace(`app.asar${sep}`, `app.asar.unpacked${sep}`)
}

/** Built by `npm run build:native`. */
function addonPath(): string {
  return unpackedResource('native', 'es_node.node')
}

export function metronomeSoundPaths(sound: MetronomeSound): { downbeat: string; beat: string } {
  return {
    downbeat: unpackedResource('metronome', sound, 'downbeat.wav'),
    beat: unpackedResource('metronome', sound, 'beat.wav')
  }
}

/** Changes whenever the addon is rebuilt, so results it learnt can be told from a newer build's. */
export function nativeBuild(): string {
  const { size, mtimeMs } = statSync(addonPath())
  return `${size}:${mtimeMs}`
}

let loaded: NativeModule | undefined

export function loadNative(): NativeModule {
  if (loaded) return loaded
  const module = { exports: {} as NativeModule }
  process.dlopen(module, addonPath())
  loaded = module.exports
  return loaded
}
