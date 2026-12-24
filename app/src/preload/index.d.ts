import type { AnalysisJob, AnalysisProgress, MenuCommand, SectionStart } from './analysis'
import type { AutoCueProgress, AutoCueRequest, CueSort } from './autoCue'
import type { AudioApi } from './audio'
import type { EngineCallArgs } from './engine'
import type { PluginsApi } from './plugins'
import type { PersistedFile, PersistedSnapshot } from '../shared/persistedFiles'
import type { Update } from '../shared/updates'
import type { ZipProgress, ZipResult, ZipSource } from '../shared/zip'

export interface Api {
  platform: string
  /** The operating system's Music folder. */
  musicDirectory: string
  version: string
  electronVersion: string
  call<T = unknown>(...args: EngineCallArgs): Promise<T>
  onEvent(listener: (event: string, data: unknown) => void): () => void
  showItemInFolder(path: string): Promise<void>
  choosePath(kind: 'audio' | 'folder', defaultPath?: string): Promise<string | null>
  /** Asks for files or folders to import, and returns the audio files they hold. */
  chooseImport(kind: 'files' | 'folder'): Promise<string[]>
  /** Expands dropped folders into the audio files under them. */
  expandPaths(paths: string[]): Promise<string[]>
  pathForFile(file: File): string
  /** Moves files to the Trash and returns the ones that could not be moved. */
  trash(paths: string[]): Promise<string[]>
  /** Asks where to save, then archives the sources there. Null when the save is cancelled. */
  exportZip(name: string, sources: ZipSource[]): Promise<ZipResult | null>
  onZipProgress(listener: (progress: ZipProgress) => void): () => void
  onMenu(listener: (command: MenuCommand) => void): () => void
  analyse(jobs: AnalysisJob[], concurrency: number): Promise<void>
  /** Applies to track analysis, waveform scans and auto-cue alike. */
  setAnalysisRaisePriority(on: boolean): void
  cancelAnalysis(): Promise<void>
  /** The sections our analysis finds on the track's own grid, without writing anything. */
  trackSections(id: string): Promise<SectionStart[]>
  onAnalysis(listener: (progress: AnalysisProgress) => void): () => void
  /** Learns a cue style from the palette's tracks and places cues with it, marked automatic. */
  autoCue(request: AutoCueRequest): Promise<void>
  /** The style, as JSON, the palette's tracks teach for cues of `sort`. */
  learnCueStyle(paletteIds: string[], sort: CueSort): Promise<string>
  cancelAutoCue(): Promise<void>
  onAutoCue(listener: (progress: AutoCueProgress) => void): () => void
  loadPersisted(file: PersistedFile): PersistedSnapshot
  writePersisted(file: PersistedFile, key: string, value: string): void
  replacePersisted(file: PersistedFile, values: Record<string, unknown>): void
  /** Clears every preference and all app state, and quits the app. */
  resetSettings(): void
  readSettingsFile(): Promise<{ path: string; text: string }>
  /** Replaces every preference with the file's text, or returns why the text was refused. */
  applySettingsFile(text: string): Promise<string | null>
  /** After a save from the config editor, or an edit made in another app. */
  onSettingsFileChanged(listener: (values: Record<string, unknown>) => void): () => void
  /** Opens the file in the system's default app, and returns the error message, empty when it opened. */
  openSettingsFile(): Promise<string>
  /** The newest GitHub release on this build's channel, if newer than the running version. */
  checkForUpdate(): Promise<Update | null>
}

declare global {
  interface Window {
    api: Api
    audio: AudioApi
    plugins: PluginsApi
  }
}
