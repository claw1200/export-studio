<script lang="ts">
  import { getApp } from '$lib/context'
  import { styleRows } from '$lib/cueStyle'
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
    <p class="mt-1.5 text-[12.5px] leading-relaxed text-muted">
      Learnt from the cues you placed yourself on the palette’s {paletteIds.length}
      {paletteIds.length === 1 ? 'track' : 'tracks'}. Auto cue places cues by these rules, most useful first.
    </p>
    {#each styles as style (style.title)}
      <h3 class="mt-4 mb-1 text-[10.5px] font-semibold tracking-wider text-faint uppercase">{style.title}</h3>
      {#await style.learnt}
        <p class="text-[12px] text-faint">Learning…</p>
      {:then learnt}
        {@const rows = styleRows(learnt)}
        {#if rows.length}
          <ul class="space-y-1">
            {#each rows as row (row.label)}
              <li class="flex items-baseline gap-3 text-[12.5px]">
                <span class="flex-1">{row.label}</span>
                <span class="tabular shrink-0 text-[11px] text-faint">
                  right {row.cuesFound}, wrong {row.cuesMisplaced}
                </span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-[12px] text-faint">No habit shows up often enough to learn.</p>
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
