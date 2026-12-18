import type { Component } from 'svelte'
import type { Experiment } from '$lib/components/settings/experiments'

export type PluginItem = {
  /** Unique across all of the plugin's sections. */
  id: string
  title: string
  icon: Component<{ class?: string }>
  view: Component<{ itemId: string }>
}

export type PluginSection = {
  id: string
  title: string
  items: PluginItem[]
}

export type Plugin = {
  id: string
  experiment: Experiment
  sidebar?: PluginSection[]
}

export function definePlugin(plugin: Plugin): Plugin {
  return plugin
}
