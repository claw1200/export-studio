import type { Component } from 'svelte'
import type { Experiment } from '$lib/components/settings/experiments'
import type { TrackActions } from '$lib/modes/types'
import type { Track } from '$lib/types'

export type PluginViewProps = {
  itemId: string
  actions: TrackActions
  /** What the mode does with a track opened from the browser, such as loading it onto a deck. */
  onactivate: (track: Track) => void
}

export type PluginItem = {
  /** Unique across all of the plugin's sections. */
  id: string
  title: string
  icon: Component<{ class?: string }>
  view: Component<PluginViewProps>
  /** Shown in place of the track info panel while `view` is. */
  inspector?: Component<{ itemId: string }>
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
