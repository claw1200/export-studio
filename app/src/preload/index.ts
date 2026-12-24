import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AudioApi, DeckEvent, Tick } from './audio'
import type { AnalysisJob, AnalysisProgress, MenuCommand, SectionStart } from './analysis'
import type { AutoCueProgress, AutoCueRequest, CueSort } from './autoCue'
import type { EngineCallArgs } from './engine'
import type { PluginsApi } from './plugins'
import { type CallResult, resultOrThrow } from '../shared/callResult'
import type { PersistedFile, PersistedSnapshot } from '../shared/persistedFiles'
import type { Update } from '../shared/updates'
import type { ZipProgress, ZipResult, ZipSource } from '../shared/zip'

const api = {
  platform: process.platform,
  musicDirectory: ipcRenderer.sendSync('app:music') as string,
  version: ipcRenderer.sendSync('app:version') as string,
  electronVersion: process.versions.electron,

  async call<T = unknown>(...args: EngineCallArgs): Promise<T> {
    const [method, params] = args
    return invokeForResult<T>('engine:call', method, params)
  },

  onEvent(listener: (event: string, data: unknown) => void): () => void {
    const handler = (_: Electron.IpcRendererEvent, event: string, data: unknown): void => listener(event, data)
    ipcRenderer.on('engine:event', handler)
    return () => ipcRenderer.removeListener('engine:event', handler)
  },

  showItemInFolder(path: string): Promise<void> {
    return ipcRenderer.invoke('shell:showItem', path)
  },

  choosePath(kind: 'audio' | 'folder', defaultPath?: string): Promise<string | null> {
    return ipcRenderer.invoke('dialog:choose', kind, defaultPath)
  },

  chooseImport(kind: 'files' | 'folder'): Promise<string[]> {
    return ipcRenderer.invoke('dialog:import', kind)
  },

  expandPaths(paths: string[]): Promise<string[]> {
    return ipcRenderer.invoke('files:expand', paths)
  },

  pathForFile(file: File): string {
    return webUtils.getPathForFile(file)
  },

  trash(paths: string[]): Promise<string[]> {
    return ipcRenderer.invoke('shell:trash', paths)
  },

  exportZip(name: string, sources: ZipSource[]): Promise<ZipResult | null> {
    return ipcRenderer.invoke('zip:export', name, sources)
  },

  onZipProgress(listener: (progress: ZipProgress) => void): () => void {
    return subscribe<ZipProgress>('zip:progress', listener)
  },

  onMenu(listener: (command: MenuCommand) => void): () => void {
    return subscribe<MenuCommand>('menu:command', listener)
  },

  analyse(jobs: AnalysisJob[], concurrency: number): Promise<void> {
    return ipcRenderer.invoke('analysis:enqueue', jobs, concurrency)
  },

  setAnalysisRaisePriority(on: boolean): void {
    ipcRenderer.send('analysis:raisePriority', on)
  },

  cancelAnalysis(): Promise<void> {
    return ipcRenderer.invoke('analysis:cancel')
  },

  trackSections(id: string): Promise<SectionStart[]> {
    return ipcRenderer.invoke('analysis:sections', id)
  },

  onAnalysis(listener: (progress: AnalysisProgress) => void): () => void {
    return subscribe<AnalysisProgress>('analysis:progress', listener)
  },

  autoCue(request: AutoCueRequest): Promise<void> {
    return ipcRenderer.invoke('autoCue:run', request)
  },

  learnCueStyle(paletteIds: string[], sort: CueSort): Promise<string> {
    return ipcRenderer.invoke('autoCue:learn', paletteIds, sort)
  },

  cancelAutoCue(): Promise<void> {
    return ipcRenderer.invoke('autoCue:cancel')
  },

  onAutoCue(listener: (progress: AutoCueProgress) => void): () => void {
    return subscribe<AutoCueProgress>('autoCue:progress', listener)
  },

  loadPersisted(file: PersistedFile): PersistedSnapshot {
    return ipcRenderer.sendSync('persisted:load', file)
  },

  writePersisted(file: PersistedFile, key: string, value: string): void {
    ipcRenderer.send('persisted:set', file, key, value)
  },

  replacePersisted(file: PersistedFile, values: Record<string, unknown>): void {
    ipcRenderer.send('persisted:replace', file, values)
  },

  resetSettings(): void {
    ipcRenderer.send('settings:reset')
  },

  readSettingsFile(): Promise<{ path: string; text: string }> {
    return ipcRenderer.invoke('settings:readFile')
  },

  applySettingsFile(text: string): Promise<string | null> {
    return ipcRenderer.invoke('settings:applyFile', text)
  },

  onSettingsFileChanged(listener: (values: Record<string, unknown>) => void): () => void {
    return subscribe<Record<string, unknown>>('settings:fileChanged', listener)
  },

  openSettingsFile(): Promise<string> {
    return ipcRenderer.invoke('settings:openFile')
  },

  checkForUpdate(): Promise<Update | null> {
    return ipcRenderer.invoke('updates:check')
  }
}

async function invokeForResult<T>(channel: string, ...args: unknown[]): Promise<T> {
  return resultOrThrow<T>((await ipcRenderer.invoke(channel, ...args)) as CallResult)
}

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_: Electron.IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

let sequence = 0

const audio: AudioApi = {
  status: () => ipcRenderer.invoke('audio:status'),
  send: (command) => {
    ipcRenderer.send('deck:cmd', command, ++sequence)
    return sequence
  },
  outputDevices: () => ipcRenderer.invoke('audio:outputDevices'),
  switchOutput: (deviceId) => ipcRenderer.invoke('audio:switchOutput', deviceId),
  onTick: (listener) => subscribe<Tick>('deck:tick', listener),
  onEvent: (listener) => subscribe<DeckEvent>('deck:event', listener),
  analyse: (trackId, bands, quality = 100) => ipcRenderer.invoke('wave:analyse', trackId, bands, quality)
}

const plugins: PluginsApi = {
  call: (pluginId, method, ...args) => invokeForResult('plugin:call', pluginId, method, ...args),
  onEvent(pluginId, listener) {
    const handler = (_: Electron.IpcRendererEvent, senderId: string, event: unknown): void => {
      if (senderId === pluginId) listener(event)
    }
    ipcRenderer.on('plugin:event', handler)
    return () => ipcRenderer.removeListener('plugin:event', handler)
  }
}

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld('audio', audio)
contextBridge.exposeInMainWorld('plugins', plugins)
