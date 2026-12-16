import type { Component } from 'svelte'
import { PHRASE_EDITING } from '$lib/experiments/phraseEditing'
import { ROLLING_WAVEFORM } from '$lib/experiments/rollingWaveform'
import { PLUGINS } from '$lib/plugins/registry'
import type { Setting } from '$lib/settings'
import RollingWaveformSettings from './RollingWaveformSettings.svelte'

export type SettingsPageComponent = Component<{ title: string }>

export type Experiment = {
  enabled: Setting<boolean>
  page?: SettingsPageComponent
}

export const EXPERIMENTS: Experiment[] = [
  { enabled: ROLLING_WAVEFORM, page: RollingWaveformSettings },
  { enabled: PHRASE_EDITING },
  ...PLUGINS.map((plugin) => plugin.experiment)
]
