import { SvelteMap } from 'svelte/reactivity'
import { sameJson } from '../../../shared/jsonc'
import { type PersistedFile, splitOutAppState } from '../../../shared/persistedFiles'

export const SETTINGS_TABS = [
  'general',
  'audio',
  'display',
  'theme',
  'mix',
  'analysis',
  'convert',
  'database',
  'keyboard',
  'experiments',
  'developer'
] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]

/** Undefined when the raw value is not one the setting can hold. */
export type Parse<T> = ((raw: unknown) => T | undefined) & {
  choices?: readonly T[]
  range?: { min: number; max: number }
}

/** A key an earlier version kept this setting under, read with the setting's own parser unless it says otherwise. */
type FormerKey<T> = string | { key: string; parse: Parse<T> }

export type SettingDefinition<T> = {
  tab: SettingsTab
  label: string
  description: string
  parse: Parse<T>
  /** What a value in settings.json looks like, where the parser's choices or range do not say. */
  format?: string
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

export const flag: Parse<boolean> = Object.assign((raw: unknown) => (typeof raw === 'boolean' ? raw : undefined), {
  choices: [true, false]
})

export function oneOf<T extends string | number>(ids: readonly T[]): Parse<T> {
  return Object.assign((raw: unknown) => ids.find((id) => id === raw), { choices: ids })
}

export function numberIn(min: number, max: number): Parse<number> {
  return Object.assign(
    (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : undefined),
    { range: { min, max } }
  )
}

export function wholeNumberIn(min: number, max: number): Parse<number> {
  const inRange = numberIn(min, max)
  return Object.assign(
    (raw: unknown) => {
      const n = inRange(raw)
      return n === undefined ? undefined : Math.round(n)
    },
    { range: { min, max } }
  )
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
const settingValues = new SvelteMap(settingsFile.values)
const stateValues = stateFile.values

// Before settings.json existed, preferences lived in this origin's localStorage.
if (!settingsFile.existed) {
  const legacy = splitOutAppState(legacyLocalStorage())
  for (const [key, value] of Object.entries(legacy.settings)) settingValues.set(key, value)
  for (const [key, value] of Object.entries(legacy.state)) stateValues.set(key, value)
  window.api.replacePersisted('state', Object.fromEntries(stateValues))
}

function takeEditedFile(values: Record<string, unknown>): void {
  for (const key of [...settingValues.keys()]) if (!(key in values)) settingValues.delete(key)
  for (const [key, value] of Object.entries(values)) {
    if (!sameJson(settingValues.get(key), value)) settingValues.set(key, value)
  }
}

if (typeof window !== 'undefined') window.api?.onSettingsFileChanged?.(takeEditedFile)

const upgradingStringFile = settingValues.size > 0 && [...settingValues.values()].every((v) => typeof v === 'string')

const definitions: Setting<unknown>[] = []
const retiredKeys = new Set<string>()
let savePending = false

function tabIndex(setting: Setting<unknown>): number {
  return SETTINGS_TABS.indexOf(setting.tab)
}

/** Defined settings by tab, then in the order they were defined; keys no setting claims come last, A–Z. */
export function settingsInFileOrder(values: ReadonlyMap<string, unknown>): Record<string, unknown> {
  const defined = allSettings().map((setting) => setting.key)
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

/** Values can arrive as Svelte state proxies, which IPC cannot send, and which their store goes on changing. */
function plainCopy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export class Setting<T> {
  readonly key: string
  readonly tab: SettingsTab
  readonly label: string
  readonly description: string
  readonly default: T
  readonly parse: Parse<T>
  private readonly format?: string
  /** Parsing again only when the stored value changes keeps an object value the same object between reads. */
  private lastRead?: { raw: unknown; value: T }

  constructor(key: string, definition: SettingDefinition<T>) {
    this.key = key
    this.tab = definition.tab
    this.label = definition.label
    this.description = definition.description
    this.default = definition.default
    this.parse = definition.parse
    this.format = definition.format
  }

  get valueHint(): string | undefined {
    const { choices, range } = this.parse
    if (this.format) return this.format
    if (choices) return `One of ${choices.map((choice) => JSON.stringify(choice)).join(', ')}.`
    if (range) return `A number from ${range.min} to ${range.max}.`
    return undefined
  }

  get value(): T {
    const raw = settingValues.get(this.key)
    if (!this.lastRead || this.lastRead.raw !== raw) this.lastRead = { raw, value: this.parse(raw) ?? this.default }
    return this.lastRead.value
  }

  /** The default is not written, so a later version's better default still reaches this setting. */
  set(value: T): void {
    if (sameJson(value, this.default)) settingValues.delete(this.key)
    else settingValues.set(this.key, plainCopy(value))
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

export function allSettings(): readonly Setting<unknown>[] {
  return definitions.toSorted((a, b) => tabIndex(a) - tabIndex(b))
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
