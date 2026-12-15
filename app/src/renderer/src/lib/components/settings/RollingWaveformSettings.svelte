<script lang="ts">
  import type { Percent } from '$lib/deck/stored'
  import { PLAYHEAD_LEFT_LIMIT, PLAYHEAD_MOVEMENT, PLAYHEAD_RIGHT_LIMIT } from '$lib/experiments/rollingWaveform'
  import type { Setting } from '$lib/settings'
  import { allOf, storedSetting } from './resettable'
  import SettingSlider from './SettingSlider.svelte'
  import SettingsPage from './SettingsPage.svelte'

  let { title }: { title: string } = $props()

  const SLIDERS: Setting<Percent>[] = [PLAYHEAD_MOVEMENT, PLAYHEAD_LEFT_LIMIT, PLAYHEAD_RIGHT_LIMIT]
  const defaults = allOf(...SLIDERS.map(storedSetting))
</script>

<SettingsPage {title} {defaults}>
  {#each SLIDERS as slider (slider.key)}
    <SettingSlider
      label={slider.label}
      description={slider.description}
      min={slider.parse.range?.min ?? 0}
      max={slider.parse.range?.max ?? 100}
      step={5}
      value={slider.value}
      valueText="{slider.value}%"
      onchange={(percent) => slider.set(percent)}
    />
  {/each}
</SettingsPage>
