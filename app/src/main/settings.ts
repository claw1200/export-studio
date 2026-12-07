import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { type PersistedFile, splitOutAppState } from '../shared/persistedFiles'
import { inSettingsFileOrder } from '../shared/settingsFileOrder'
import { bagFrom, isPlainObject, JsonFile } from './jsonFile'

export const settings = new JsonFile('settings.json', inSettingsFileOrder)
export const appState = new JsonFile('state.json')

const FILES: Record<PersistedFile, JsonFile> = { settings, state: appState }

export function loadSettings(): void {
  settings.load()
  appState.load()
  if (!appState.existed) moveAppStateOutOfSettings()
}

function moveAppStateOutOfSettings(): void {
  const { settings: preferences, state } = splitOutAppState(settings.all())
  if (Object.keys(state).length === 0) return
  appState.replaceAll(state)
  settings.replaceAll(preferences)
}

function settingsTextProblem(text: string): string | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (err) {
    return (err as Error).message
  }
  if (!isPlainObject(raw)) return 'The file must hold a single JSON object.'
  for (const [key, value] of Object.entries(raw)) {
    if (!key) return 'Setting names cannot be empty.'
    if (typeof value !== 'string') return `"${key}" must be a string. Nested values are stored as quoted JSON.`
  }
  return null
}

function persistedFile(name: unknown): JsonFile | undefined {
  return typeof name === 'string' ? FILES[name as PersistedFile] : undefined
}

export function registerSettings({ beforeWindowReload }: { beforeWindowReload: () => void }): void {
  ipcMain.on('persisted:load', (event, name: unknown) => {
    const file = persistedFile(name)
    event.returnValue = { exists: file?.existed ?? false, values: file?.all() ?? {} }
  })
  ipcMain.on('persisted:set', (_event, name: unknown, key: unknown, value: unknown) => {
    if (typeof key !== 'string' || !key || typeof value !== 'string') return
    persistedFile(name)?.set(key, value)
  })
  ipcMain.on('persisted:replace', (_event, name: unknown, next: unknown) =>
    persistedFile(name)?.replaceAll(bagFrom(next))
  )
  // Every store reads its preferences once at startup, so the defaults only take hold on the next launch.
  ipcMain.on('settings:reset', () => {
    for (const file of Object.values(FILES)) file.replaceAll(Object.create(null))
    for (const win of BrowserWindow.getAllWindows()) win.hide()
    app.quit()
  })
  ipcMain.handle('settings:readFile', () => ({ path: settings.path, text: settings.text() }))
  ipcMain.handle('settings:applyFile', (_event, text: unknown) => {
    if (typeof text !== 'string') return 'Expected the file as text.'
    const problem = settingsTextProblem(text)
    if (problem) return problem
    settings.replaceAll(bagFrom(JSON.parse(text)))
    beforeWindowReload()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.reload()
    return null
  })
  ipcMain.handle('settings:openFile', () => {
    settings.flush()
    return shell.openPath(settings.path)
  })
}

export function flushSettings(): void {
  for (const file of Object.values(FILES)) file.flush()
}
