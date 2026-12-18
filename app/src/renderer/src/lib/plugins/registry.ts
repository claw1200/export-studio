import type { PluginSource } from '$lib/types'
import type { Plugin, PluginItem } from './plugin'

export const PLUGINS: readonly Plugin[] = Object.values(
  import.meta.glob<Plugin>('../../../../../plugins/*/renderer/index.ts', { eager: true, import: 'default' })
)

export function enabledPlugins(): Plugin[] {
  return PLUGINS.filter((plugin) => plugin.experiment.enabled.value)
}

export function enabledPluginItem({ pluginId, itemId }: PluginSource): PluginItem | undefined {
  return enabledPlugins()
    .find((plugin) => plugin.id === pluginId)
    ?.sidebar?.flatMap((section) => section.items)
    .find((item) => item.id === itemId)
}
