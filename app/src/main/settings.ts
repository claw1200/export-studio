import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { inSettingsFileOrder } from '../shared/settingsFileOrder'

/** Preferences file in the user-data directory, which stays in place across updates. */
const FILE_NAME = 'settings.json'

type Bag = Record<string, string>

let values: Bag = Object.create(null)
let path = ''
let existed = false
let dirty = false
let pending: ReturnType<typeof setTimeout> | null = null

function bagFrom(raw: unknown): Bag {
  const bag: Bag = Object.create(null)
  if (!isPlainObject(raw)) return bag
  for (const [key, value] of Object.entries(raw)) {
    if (key && typeof value === 'string') bag[key] = value
  }
  return bag
}

function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw)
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

function serialize(bag: Bag): string {
  return `${JSON.stringify(inSettingsFileOrder(bag), null, 2)}\n`
}

function writeNow(): void {
  if (!path) return
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  writeFileSync(tmp, serialize(values))
  renameSync(tmp, path)
  existed = true
}

function schedule(): void {
  dirty = true
  if (pending) clearTimeout(pending)
  pending = setTimeout(() => {
    pending = null
    try {
      writeNow()
      dirty = false
    } catch (err) {
      console.error('[settings] failed to write', err)
    }
  }, 150)
}

/** Loads the preferences file. A missing file is a first launch, not an empty one. */
export function loadSettings(): void {
  path = join(app.getPath('userData'), FILE_NAME)
  try {
    values = bagFrom(JSON.parse(readFileSync(path, 'utf8')))
    existed = true
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') console.error('[settings] failed to read', err)
    values = Object.create(null)
    existed = false
  }
}

export function readSetting(key: string): string | undefined {
  return values[key]
}

export function writeSetting(key: string, value: string): void {
  values[key] = value
  schedule()
}

export function registerSettings({ beforeWindowReload }: { beforeWindowReload: () => void }): void {
  ipcMain.on('settings:load', (event) => {
    event.returnValue = { exists: existed, values: { ...values } }
  })
  ipcMain.on('settings:set', (_event, key: unknown, value: unknown) => {
    if (typeof key !== 'string' || !key || typeof value !== 'string') return
    writeSetting(key, value)
  })
  ipcMain.on('settings:replace', (_event, next: unknown) => replaceAll(bagFrom(next)))
  // Every store reads its preferences once at startup, so the defaults only take hold on the next launch.
  ipcMain.on('settings:reset', () => {
    replaceAll(Object.create(null))
    for (const win of BrowserWindow.getAllWindows()) win.hide()
    app.quit()
  })
  ipcMain.handle('settings:readFile', () => {
    flushSettings()
    return { path, text: readFileText() }
  })
  ipcMain.handle('settings:applyFile', (_event, text: unknown) => {
    if (typeof text !== 'string') return 'Expected the file as text.'
    const problem = settingsTextProblem(text)
    if (problem) return problem
    replaceAll(bagFrom(JSON.parse(text)))
    beforeWindowReload()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.reload()
    return null
  })
  ipcMain.handle('settings:openFile', () => {
    flushSettings()
    return shell.openPath(path)
  })
}

function replaceAll(next: Bag): void {
  values = next
  dirty = true
  flushSettings()
}

function readFileText(): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return serialize(values)
  }
}

/** Writes any change still waiting on the debounce, including during quit. */
export function flushSettings(): void {
  if (!dirty) return
  if (pending) {
    clearTimeout(pending)
    pending = null
  }
  try {
    writeNow()
    dirty = false
  } catch (err) {
    console.error('[settings] failed to write', err)
  }
}
