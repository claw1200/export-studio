import type { Component } from 'svelte'
import { PHRASE_EDITING } from '$lib/experiments/phraseEditing'
import { ROLLING_WAVEFORM } from '$lib/experiments/rollingWaveform'
import { PLUGINS } from '$lib/plugins/registry'
import type { Setting } from '$lib/settings'
import type { Resettable } from './resettable'
import RollingWaveformSettings from './RollingWaveformSettings.svelte'

export type SettingsPageComponent = Component<{ title: string }>

export type Experiment = {
  enabled: Setting<boolean>
  page?: SettingsPageComponent
  /** What it keeps outside its settings, for resetting along with them. */
  stored?: Resettable
}

export const EXPERIMENTS: Experiment[] = [
  { enabled: ROLLING_WAVEFORM, page: RollingWaveformSettings },
  { enabled: PHRASE_EDITING },
  ...PLUGINS.map((plugin) => plugin.experiment)
]
