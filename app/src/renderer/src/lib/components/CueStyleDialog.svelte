<script lang="ts">
  import { getApp } from '$lib/context'
  import { memorySummary, padRules, type MemorySummary, type PadRule } from '$lib/cueStyle'
  import { ipcErrorMessage } from '$lib/ipcError'
  import { suspendModal } from '$lib/modal'
  import type { CueSort, CueStyle } from '../../../../preload/autoCue'

  let { onclose }: { onclose: () => void } = $props()

  const { keybinds, library } = getApp()
  const paletteIds = library.cuePalette.ids
  const learn = (sort: CueSort): Promise<CueStyle> =>
    window.api.learnCueStyle(paletteIds, sort).then((json) => JSON.parse(json) as CueStyle)
  const styles = [
    { title: 'Memory cues', learnt: learn('memory') },
    { title: 'Hot cues', learnt: learn('hot') }
  ]
</script>

<dialog
  {@attach suspendModal(keybinds)}
  class="no-drag m-auto w-[460px] max-w-[calc(100vw-48px)] rounded-xl border border-line bg-surface p-0 text-fg shadow-2xl shadow-black/60 backdrop:bg-black/60"
  aria-label="What the cue palette teaches"
  onclose={() => onclose()}
  onclick={(e) => {
    if (e.target === e.currentTarget) e.currentTarget.close()
  }}
>
  <form method="dialog" class="p-5">
    <h2 class="text-[13.5px] font-semibold">What the cue palette teaches</h2>
    <p class="mt-1 text-[12px] text-muted">
      From your own cues on {paletteIds.length}
      {paletteIds.length === 1 ? 'track' : 'tracks'}. Shows only what auto cue uses, and how often you cue it.
    </p>
    {#each styles as style (style.title)}
      <h3 class="mt-4 mb-1.5 text-[10.5px] font-semibold tracking-wider text-faint uppercase">{style.title}</h3>
      {#await style.learnt}
        <p class="text-[12px] text-faint">Learning…</p>
      {:then learnt}
        {#if learnt.cues === 'memory'}
          {@render memory(memorySummary(learnt))}
        {:else}
          {@render pads(padRules(learnt))}
        {/if}
      {:catch error}
        <p class="text-[12px] text-faint">{ipcErrorMessage(error)}</p>
      {/await}
    {/each}
    <div class="mt-5 flex justify-end">
      <button value="close" class="h-7 rounded-md bg-accent px-3 text-[12.5px] font-medium text-bg hover:bg-accent/90">
        Done
      </button>
    </div>
  </form>
</dialog>

{#snippet nothingLearnt()}
  <p class="text-[12px] text-faint">No habit shows up often enough to learn.</p>
{/snippet}

{#snippet percentOf(value: number)}
  <span class="tabular text-faint">{value}%</span>
{/snippet}

{#snippet memory(summary: MemorySummary)}
  {#if summary.cued.length}
    <div class="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5">
      {#each summary.cued as { kind, places } (kind)}
        <span class="text-[12.5px] font-medium capitalize">{kind}</span>
        <div class="flex flex-wrap gap-1">
          {#each places as place (place.label)}
            <span class="rounded-md bg-raised px-1.5 py-0.5 text-[11.5px]"
              >{place.label} {@render percentOf(place.percent)}</span
            >
          {/each}
        </div>
      {/each}
    </div>
    <p class="mt-2 text-[11px] text-faint">
      Only places you cue {summary.leastPercent}% of the time or more, and never within {summary.barsApart} bars of another
      cue.
      {#if summary.notCued.length}Never cues a {summary.notCued.join(' or ')}.{/if}
    </p>
  {:else}
    {@render nothingLearnt()}
  {/if}
{/snippet}

{#snippet pads(rules: PadRule[])}
  {#if rules.length}
    <div class="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 gap-y-1 text-[12.5px]">
      {#each rules as { pad, rule, percent } (pad)}
        <span class="rounded bg-raised px-1.5 text-[11px] font-semibold">{pad}</span>
        <span>{rule}</span>
        <span class="text-[11px]">{@render percentOf(percent)}</span>
      {/each}
    </div>
  {:else}
    {@render nothingLearnt()}
  {/if}
{/snippet}
