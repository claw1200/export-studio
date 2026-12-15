import type { Component } from 'svelte'
import { ROLLING_WAVEFORM } from '$lib/experiments/rollingWaveform'
import type { Setting } from '$lib/settings'
import RollingWaveformSettings from './RollingWaveformSettings.svelte'

export type Experiment = {
  enabled: Setting<boolean>
  page: Component<{ title: string }>
}

export const EXPERIMENTS: Experiment[] = [{ enabled: ROLLING_WAVEFORM, page: RollingWaveformSettings }]
