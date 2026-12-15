<script lang="ts">
  import { Settings } from '@lucide/svelte'
  import type { Experiment } from './experiments'
  import ExperimentDialog from './ExperimentDialog.svelte'
  import SettingText from './SettingText.svelte'
  import SwitchTrack from './SwitchTrack.svelte'

  let { experiment }: { experiment: Experiment } = $props()

  const enabled = $derived(experiment.enabled)
  let showingSettings = $state(false)
</script>

<section class="flex items-center gap-3 rounded-lg border border-line-soft bg-bg/50 p-3" aria-label={enabled.label}>
  <SettingText label={enabled.label} description={enabled.description} />
  {#if experiment.page}
    <button
      type="button"
      class="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-hover hover:text-fg"
      aria-label="{enabled.label} settings"
      title="Settings"
      onclick={() => (showingSettings = true)}
    >
      <Settings class="size-4" />
    </button>
  {/if}
  <button
    type="button"
    class="shrink-0 rounded-full"
    role="switch"
    aria-checked={enabled.value}
    aria-label={enabled.label}
    onclick={() => enabled.set(!enabled.value)}
  >
    <SwitchTrack on={enabled.value} />
  </button>
</section>

{#if showingSettings && experiment.page}
  <ExperimentDialog title={enabled.label} page={experiment.page} onclose={() => (showingSettings = false)} />
{/if}
