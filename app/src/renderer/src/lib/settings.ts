import { type PersistedFile, splitOutAppState } from '../../../shared/persistedFiles'

class PersistedBag {
  readonly existed: boolean
  private readonly file: PersistedFile
  private readonly values = new Map<string, string>()

  constructor(file: PersistedFile) {
    this.file = file
    const snapshot = window.api.loadPersisted(file)
    this.existed = snapshot.exists
    for (const [key, value] of Object.entries(snapshot.values)) {
      if (typeof value === 'string') this.values.set(key, value)
    }
  }

  get(key: string): string | null {
    return this.values.get(key) ?? null
  }

  set(key: string, value: string): void {
    this.values.set(key, value)
    window.api.writePersisted(this.file, key, value)
  }

  adopt(values: Record<string, string>): void {
    for (const [key, value] of Object.entries(values)) this.values.set(key, value)
    window.api.replacePersisted(this.file, Object.fromEntries(this.values))
  }

  clear(): void {
    this.values.clear()
  }
}

function legacyLocalStorage(): Record<string, string> {
  const values: Record<string, string> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key) continue
      const value = localStorage.getItem(key)
      if (value != null) values[key] = value
    }
  } catch {
    // A locked-down page can refuse localStorage; the file store still works.
  }
  return values
}

const hasPersistence = typeof window !== 'undefined' && typeof window.api?.loadPersisted === 'function'
const settings = hasPersistence ? new PersistedBag('settings') : null
const appState = hasPersistence ? new PersistedBag('state') : null

// Before settings.json existed, preferences lived in this origin's localStorage.
if (settings && appState && !settings.existed) {
  const legacy = splitOutAppState(legacyLocalStorage())
  settings.adopt(legacy.settings)
  appState.adopt(legacy.state)
}

export function getSetting(key: string): string | null {
  return settings?.get(key) ?? null
}

export function setSetting(key: string, value: string): void {
  settings?.set(key, value)
}

export function getState(key: string): string | null {
  return appState?.get(key) ?? null
}

export function setState(key: string, value: string): void {
  appState?.set(key, value)
}

/** Clears every preference and all app state and quits, so the next launch starts on the defaults. */
export function resetSettings(): void {
  settings?.clear()
  appState?.clear()
  window.api.resetSettings()
}
