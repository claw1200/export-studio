<script lang="ts">
  import { getApp } from '$lib/context'
  import {
    DEFAULT_METRONOME,
    METRONOME_LEVEL,
    METRONOME_SOUND,
    METRONOME_SOUND_CHOICES
  } from '$lib/deck/metronome.svelte'
  import { DEFAULT_NORMALISATION, NORMALISATION, type Normalisation } from '$lib/deck/output.svelte'
  import { formatLevel } from '$lib/format'
  import type { Choice } from './choice'
  import OutputDeviceSetting from './OutputDeviceSetting.svelte'
  import { allOf, setting } from './resettable'
  import SettingChoice from './SettingChoice.svelte'
  import SettingSlider from './SettingSlider.svelte'
  import SettingsPage from './SettingsPage.svelte'

  let { title }: { title: string } = $props()

  const { decks } = getApp()
  const output = decks.output
  const metronome = decks.metronome

  const NORMALISATION_CHOICES: Choice<Normalisation>[] = [
    { id: 'off', label: 'Off' },
    { id: '0', label: '0 dB' },
    { id: '-3', label: '−3 dB' },
    { id: '-6', label: '−6 dB' }
  ]

  const defaults = allOf(
    setting(
      () => output.normalisation,
      DEFAULT_NORMALISATION,
      (n) => output.setNormalisation(n)
    ),
    setting(
      () => metronome.sound,
      DEFAULT_METRONOME.sound,
      (sound) => metronome.setSound(sound)
    ),
    setting(
      () => metronome.linearGain,
      DEFAULT_METRONOME.linearGain,
      (gain) => metronome.setLinearGain(gain)
    )
  )
</script>

<SettingsPage {title} {defaults}>
  <div class="flex flex-col gap-1">
    <OutputDeviceSetting />
    <SettingChoice
      label={NORMALISATION.label}
      description={NORMALISATION.description}
      options={NORMALISATION_CHOICES}
      current={output.normalisation}
      onpick={(n) => output.setNormalisation(n)}
    />
    <SettingChoice
      label={METRONOME_SOUND.label}
      description={METRONOME_SOUND.description}
      options={METRONOME_SOUND_CHOICES}
      current={metronome.sound}
      onpick={(sound) => metronome.setSound(sound)}
    />
    <SettingSlider
      label={METRONOME_LEVEL.label}
      description={METRONOME_LEVEL.description}
      min={0}
      max={1}
      step={0.01}
      value={metronome.linearGain}
      valueText={formatLevel(metronome.linearGain)}
      onchange={(gain) => metronome.setLinearGain(gain)}
    />
  </div>
</SettingsPage>
