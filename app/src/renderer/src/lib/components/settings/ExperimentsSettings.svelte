<script lang="ts">
  import { allSettings } from '$lib/settings'
  import ExperimentCard from './ExperimentCard.svelte'
  import { EXPERIMENTS } from './experiments'
  import { allOf, storedSetting } from './resettable'
  import SettingsPage from './SettingsPage.svelte'

  let { title }: { title: string } = $props()

  const experimentSettings = allSettings().filter((setting) => setting.tab === 'experiments')
  const storedElsewhere = EXPERIMENTS.flatMap((experiment) => experiment.stored ?? [])
  const defaults = allOf(...experimentSettings.map(storedSetting), ...storedElsewhere)
</script>

<SettingsPage {title} {defaults}>
  <div class="flex flex-col gap-2">
    {#each EXPERIMENTS as experiment (experiment.enabled.key)}
      <ExperimentCard {experiment} />
    {/each}
  </div>
</SettingsPage>
