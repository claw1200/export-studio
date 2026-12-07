import { getLocation, getNodeValue, type Node, parseTree } from 'jsonc-parser'
import { type JsoncProblem, parseJsonc, sameJson } from '../../../shared/jsonc'
import { allSettings, type Setting } from './settings'

export type SettingsFileProblem = JsoncProblem & { severity: 'error' | 'warning' }

export type SettingCompletion = { label: string; detail?: string; info?: string; insert: string }

function settingNamed(key: unknown): Setting<unknown> | undefined {
  return allSettings().find((setting) => setting.key === key)
}

function topLevelProperties(text: string): Node[] {
  const root = parseTree(text, [], { allowTrailingComma: true })
  return root?.type === 'object' ? (root.children ?? []) : []
}

function valueProblem(setting: Setting<unknown>, value: unknown): string | undefined {
  const parsed = setting.parse(value)
  const hint = setting.valueHint ? ` ${setting.valueHint}` : ''
  if (parsed === undefined) return `Not a value this setting can hold, so the default is used.${hint}`
  if (!sameJson(parsed, value)) return `Read as ${JSON.stringify(parsed)}.${hint}`
  return undefined
}

export function settingsFileProblems(text: string): SettingsFileProblem[] {
  const syntax = parseJsonc(text).problems.map((problem) => ({ ...problem, severity: 'error' as const }))
  const meaning: SettingsFileProblem[] = []
  for (const property of topLevelProperties(text)) {
    const [keyNode, valueNode] = property.children ?? []
    if (!keyNode || !valueNode) continue
    const setting = settingNamed(keyNode.value)
    const keyRange = { from: keyNode.offset, to: keyNode.offset + keyNode.length }
    if (!setting) {
      meaning.push({ ...keyRange, severity: 'warning', message: 'Unknown setting. It is kept, but nothing reads it.' })
      continue
    }
    const problem = valueProblem(setting, getNodeValue(valueNode))
    if (problem) {
      meaning.push({
        from: valueNode.offset,
        to: valueNode.offset + valueNode.length,
        severity: 'warning',
        message: problem
      })
    }
  }
  return [...syntax, ...meaning]
}

export function settingAt(text: string, offset: number): Setting<unknown> | undefined {
  const { path } = getLocation(text, offset)
  return path.length > 0 ? settingNamed(path[0]) : undefined
}

/** Setting names where a name is being typed; a setting's choices where its value is. */
export function completionsAt(text: string, offset: number): SettingCompletion[] {
  const location = getLocation(text, offset)
  if (location.path.length !== 1) return []
  if (location.isAtPropertyKey) {
    const present = new Set(topLevelProperties(text).map((property) => property.children?.[0]?.value))
    return allSettings()
      .filter((setting) => !present.has(setting.key))
      .map((setting) => ({
        label: JSON.stringify(setting.key),
        detail: setting.label,
        info: setting.description,
        insert: `${JSON.stringify(setting.key)}: ${JSON.stringify(setting.default)}`
      }))
  }
  const choices = settingNamed(location.path[0])?.parse.choices ?? []
  return choices.map((choice) => ({ label: JSON.stringify(choice), insert: JSON.stringify(choice) }))
}
