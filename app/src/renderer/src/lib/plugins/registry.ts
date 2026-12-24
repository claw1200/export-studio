import type { PluginSource } from '$lib/types'
import { requireUniqueIds } from '../../../../shared/uniqueIds'
import type { Plugin, PluginItem } from './plugin'

export const PLUGINS: readonly Plugin[] = Object.values(
  import.meta.glob<Plugin>('../../../../../plugins/*/renderer/index.ts', { eager: true, import: 'default' })
)

requireUniqueIds(
  'plugin',
  PLUGINS.map((plugin) => plugin.id)
)
for (const plugin of PLUGINS) {
  const sections = plugin.sidebar ?? []
  requireUniqueIds(
    `${plugin.id} sidebar section`,
    sections.map((section) => section.id)
  )
  requireUniqueIds(
    `${plugin.id} sidebar item`,
    sections.flatMap((section) => section.items.map((item) => item.id))
  )
}

export function enabledPlugins(): Plugin[] {
  return PLUGINS.filter((plugin) => plugin.experiment.enabled.value)
}

export function enabledPluginItem({ pluginId, itemId }: PluginSource): PluginItem | undefined {
  return enabledPlugins()
    .find((plugin) => plugin.id === pluginId)
    ?.sidebar?.flatMap((section) => section.items)
    .find((item) => item.id === itemId)
}
