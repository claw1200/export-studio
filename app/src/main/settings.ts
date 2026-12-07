import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { type PersistedFile, splitOutAppState } from '../shared/persistedFiles'
import { lineOf, parseJsonc } from '../shared/jsonc'
import { bagFrom, isPlainObject, JsonFile } from './jsonFile'

export const settings = new JsonFile('settings.json')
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
  const { value: raw, problems } = parseJsonc(text)
  const [first] = problems
  if (first) return `${first.message} on line ${lineOf(text, first.from)}.`
  if (!isPlainObject(raw)) return 'Must be a JSON object.'
  if (Object.keys(raw).some((key) => !key)) return 'Setting names cannot be empty.'
  return null
}

function persistedFile(name: unknown): JsonFile | undefined {
  return typeof name === 'string' ? FILES[name as PersistedFile] : undefined
}

function sendSettingsToWindows(): void {
  const values = settings.all()
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('settings:fileChanged', values)
}

export function registerSettings(): void {
  settings.watchForOutsideEdits(sendSettingsToWindows)
  ipcMain.on('persisted:load', (event, name: unknown) => {
    const file = persistedFile(name)
    event.returnValue = { exists: file?.existed ?? false, values: file?.all() ?? {} }
  })
  ipcMain.on('persisted:set', (_event, name: unknown, key: unknown, value: unknown) => {
    if (typeof key !== 'string' || !key) return
    persistedFile(name)?.set(key, value)
  })
  ipcMain.on('persisted:replace', (_event, name: unknown, next: unknown) =>
    persistedFile(name)?.replaceAll(bagFrom(next))
  )
  // App state is read once at startup, so its defaults only take hold on the next launch.
  ipcMain.on('settings:reset', () => {
    for (const file of Object.values(FILES)) file.replaceAll(Object.create(null))
    flushSettings()
    for (const win of BrowserWindow.getAllWindows()) win.hide()
    app.quit()
  })
  ipcMain.handle('settings:readFile', () => ({ path: settings.path, text: settings.text() }))
  ipcMain.handle('settings:applyFile', (_event, text: unknown) => {
    if (typeof text !== 'string') return 'Expected the file as text.'
    const problem = settingsTextProblem(text)
    if (problem) return problem
    settings.replaceText(text)
    settings.flush()
    sendSettingsToWindows()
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
