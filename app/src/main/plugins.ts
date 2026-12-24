import { ipcMain, type WebContents } from 'electron'
import { callResultOf } from '../shared/callResult'
import { requireUniqueIds } from '../shared/uniqueIds'
import type { MainPlugin, SendEvent } from './mainPlugin'

const found = Object.values(
  import.meta.glob<MainPlugin>('../../plugins/*/main/index.ts', { eager: true, import: 'default' })
)
requireUniqueIds(
  'plugin',
  found.map((plugin) => plugin.id)
)
const plugins = new Map(found.map((plugin) => [plugin.id, plugin]))

function methodOf(pluginId: string, name: string): MainPlugin['methods'][string] {
  const plugin = plugins.get(pluginId)
  if (!plugin) throw new Error(`Unknown plugin: ${pluginId}`)
  if (!Object.hasOwn(plugin.methods, name)) throw new Error(`Unknown method: ${pluginId}.${name}`)
  return plugin.methods[name]
}

function eventSender(window: WebContents, pluginId: string): SendEvent {
  return (event) => {
    if (!window.isDestroyed()) window.send('plugin:event', pluginId, event)
  }
}

export function registerPlugins(): void {
  ipcMain.handle('plugin:call', ({ sender }, pluginId: string, method: string, ...args: unknown[]) =>
    callResultOf(() => methodOf(pluginId, method)(eventSender(sender, pluginId), ...(args as never[])))
  )
}
