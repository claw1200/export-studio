<script lang="ts">
  import { PLAYHEAD_MOVEMENT, PLAYHEAD_RETURN } from '$lib/experiments/rollingWaveform'
  import { PLAYHEAD_RETURN_PLACES } from './playheadPlaces'
  import { allOf, storedSetting } from './resettable'
  import SettingChoice from './SettingChoice.svelte'
  import SettingSlider from './SettingSlider.svelte'
  import SettingsPage from './SettingsPage.svelte'

  let { title }: { title: string } = $props()

  const defaults = allOf(storedSetting(PLAYHEAD_MOVEMENT), storedSetting(PLAYHEAD_RETURN))
</script>

<SettingsPage {title} {defaults}>
  <SettingSlider
    label={PLAYHEAD_MOVEMENT.label}
    description={PLAYHEAD_MOVEMENT.description}
    min={0}
    max={100}
    step={5}
    value={PLAYHEAD_MOVEMENT.value}
    valueText="{PLAYHEAD_MOVEMENT.value}%"
    onchange={(movement) => PLAYHEAD_MOVEMENT.set(movement)}
  />
  <SettingChoice
    label={PLAYHEAD_RETURN.label}
    description={PLAYHEAD_RETURN.description}
    options={PLAYHEAD_RETURN_PLACES}
    current={PLAYHEAD_RETURN.value}
    onpick={(place) => PLAYHEAD_RETURN.set(place)}
  />
</SettingsPage>
