<script lang="ts">
  import { BookmarkMinus, BookmarkPlus } from '@lucide/svelte'
  import { getApp } from '$lib/context'
  import { getPlayer, onNearestBeat } from '$lib/deck/context'
  import { useShortcut } from '$lib/deck/shortcut'

  const { library } = getApp()
  const player = getPlayer()
  const shortcut = useShortcut()

  const editable = $derived(library.writable && player.cues.canWrite && !player.editing)
  const cueToRemove = $derived(player.memoryCueAtPlayhead)
  const placementLabel = $derived(player.cuePlacement === 'cuePoint' ? 'cue point' : 'playhead')
  const segment =
    'flex h-full items-center gap-1 text-muted transition hover:bg-accent-soft hover:text-accent disabled:pointer-events-none disabled:opacity-40'
</script>

<div
  class="flex h-6 shrink-0 divide-x divide-line overflow-hidden rounded border border-line text-[11px] font-semibold"
  role="group"
  aria-label="Memory cue"
>
  <button
    class={[segment, 'px-2']}
    disabled={!editable}
    onclick={() => player.addMemoryCue()}
    title="Set a memory cue at the {placementLabel}{onNearestBeat(player.quantise)}{shortcut('cue.addMemory')}"
  >
    <BookmarkPlus class="size-3" />
    Memory
  </button>
  <button
    class={[segment, 'px-1.5']}
    disabled={!editable || !cueToRemove}
    onclick={() => cueToRemove && player.cues.deleteCue(cueToRemove)}
    aria-label="Remove memory cue"
    title="Remove the memory cue at the playhead"
  >
    <BookmarkMinus class="size-3" />
  </button>
</div>
