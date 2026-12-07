import { type PersistedFile, splitOutAppState } from '../../../shared/persistedFiles'

export const SETTINGS_TABS = [
  'general',
  'display',
  'theme',
  'mix',
  'analysis',
  'convert',
  'database',
  'keyboard',
  'developer'
] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

/** Undefined when the raw value is not one the setting can hold. */
export type Parse<T> = (raw: unknown) => T | undefined

/** A key an earlier version kept this setting under, read with the setting's own parser unless it says otherwise. */
type FormerKey<T> = string | { key: string; parse: Parse<T> }

export type SettingDefinition<T> = {
  tab: SettingsTab
  parse: Parse<T>
  default: T
  /** Read in order, only while the setting itself is unset, then removed from the file. */
  formerKeys?: FormerKey<T>[]
}

export function formerField<T>(key: string, field: string, parse: Parse<T>): FormerKey<T> {
  return { key, parse: (raw) => (isPlainObject(raw) ? parse(raw[field]) : undefined) }
}

export function isPlainObject(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw)
}

export const flag: Parse<boolean> = (raw) => (typeof raw === 'boolean' ? raw : undefined)

export function oneOf<T extends string>(ids: readonly T[]): Parse<T> {
  return (raw) => ids.find((id) => id === raw)
}

export function numberIn(min: number, max: number): Parse<number> {
  return (raw) => (typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : undefined)
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** Before settings.json held typed values, every value was a string: JSON, or '1' and '0' for flags. */
export function parseOrUpgradeString<T>(parse: Parse<T>, raw: unknown): T | undefined {
  const value = parse(raw)
  if (value !== undefined || typeof raw !== 'string') return value
  let decoded: unknown
  try {
    decoded = JSON.parse(raw)
  } catch {
    decoded = undefined
  }
  return parse(decoded) ?? parse(raw === '1' ? true : raw === '0' ? false : undefined)
}

type Snapshot = { existed: boolean; values: Map<string, unknown> }

function loadSnapshot(file: PersistedFile): Snapshot {
  if (typeof window === 'undefined' || typeof window.api?.loadPersisted !== 'function') {
    return { existed: true, values: new Map() }
  }
  const { exists, values } = window.api.loadPersisted(file)
  return { existed: exists, values: new Map(Object.entries(values)) }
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

const settingsFile = loadSnapshot('settings')
const stateFile = loadSnapshot('state')
const settingValues = settingsFile.values
const stateValues = stateFile.values

// Before settings.json existed, preferences lived in this origin's localStorage.
if (!settingsFile.existed) {
  const legacy = splitOutAppState(legacyLocalStorage())
  for (const [key, value] of Object.entries(legacy.settings)) settingValues.set(key, value)
  for (const [key, value] of Object.entries(legacy.state)) stateValues.set(key, value)
  window.api.replacePersisted('state', Object.fromEntries(stateValues))
}

const upgradingStringFile = settingValues.size > 0 && [...settingValues.values()].every((v) => typeof v === 'string')

const definitions: Setting<unknown>[] = []
const retiredKeys = new Set<string>()
let savePending = false

function tabIndex(setting: Setting<unknown>): number {
  return SETTINGS_TABS.indexOf(setting.tab)
}

/** Defined settings by tab, then in the order they were defined; keys no setting claims come last, A–Z. */
export function settingsInFileOrder(values: ReadonlyMap<string, unknown>): Record<string, unknown> {
  const defined = definitions.toSorted((a, b) => tabIndex(a) - tabIndex(b)).map((setting) => setting.key)
  const claimed = new Set(defined)
  const unclaimed = [...values.keys()].filter((key) => !claimed.has(key)).sort()
  const ordered: Record<string, unknown> = {}
  for (const key of [...defined, ...unclaimed]) if (values.has(key)) ordered[key] = values.get(key)
  return ordered
}

function scheduleSave(): void {
  if (savePending || typeof window === 'undefined' || !window.api) return
  savePending = true
  queueMicrotask(() => {
    savePending = false
    for (const key of retiredKeys) settingValues.delete(key)
    retiredKeys.clear()
    window.api.replacePersisted('settings', settingsInFileOrder(settingValues))
  })
}

export class Setting<T> {
  readonly key: string
  readonly tab: SettingsTab
  readonly default: T
  private readonly parse: Parse<T>

  constructor(key: string, definition: SettingDefinition<T>) {
    this.key = key
    this.tab = definition.tab
    this.default = definition.default
    this.parse = definition.parse
  }

  get value(): T {
    return this.parse(settingValues.get(this.key)) ?? this.default
  }

  /** The default is not written, so a later version's better default still reaches this setting. */
  set(value: T): void {
    if (sameJson(value, this.default)) settingValues.delete(this.key)
    else settingValues.set(this.key, value)
    scheduleSave()
  }

  reset(): void {
    this.set(this.default)
  }
}

function adoptFormerKeys<T>(setting: Setting<T>, definition: SettingDefinition<T>): void {
  let adopted = false
  for (const former of definition.formerKeys ?? []) {
    const { key, parse } = typeof former === 'string' ? { key: former, parse: definition.parse } : former
    if (!settingValues.has(key)) continue
    retiredKeys.add(key)
    scheduleSave()
    const value = parseOrUpgradeString(parse, settingValues.get(key))
    if (value === undefined || adopted) continue
    setting.set(value)
    adopted = true
  }
}

function upgradeStoredValue<T>(setting: Setting<T>, definition: SettingDefinition<T>): void {
  if (!settingValues.has(setting.key)) {
    adoptFormerKeys(setting, definition)
    return
  }
  const raw = settingValues.get(setting.key)
  const strictlyValid = definition.parse(raw) !== undefined
  if (strictlyValid && !upgradingStringFile) return
  const value = parseOrUpgradeString(definition.parse, raw)
  if (value !== undefined) setting.set(value)
}

export function defineSetting<T>(key: string, definition: SettingDefinition<T>): Setting<T> {
  const setting = new Setting(key, definition)
  definitions.push(setting as Setting<unknown>)
  upgradeStoredValue(setting, definition)
  return setting
}

export function getState(key: string): string | null {
  const value = stateValues.get(key)
  return typeof value === 'string' ? value : null
}

export function setState(key: string, value: string): void {
  stateValues.set(key, value)
  window.api.writePersisted('state', key, value)
}

/** Clears every preference and all app state and quits, so the next launch starts on the defaults. */
export function resetSettings(): void {
  settingValues.clear()
  stateValues.clear()
  window.api.resetSettings()
}
