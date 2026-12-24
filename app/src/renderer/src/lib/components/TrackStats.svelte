<script lang="ts">
  import type { ClassValue } from 'svelte/elements'
  import type { Seconds } from '$lib/deck/clock'
  import { formatBpm, formatDuration, keyColor } from '$lib/format'

  let {
    bpm,
    musicalKey,
    duration,
    class: className
  }: { bpm: number; musicalKey: string; duration: Seconds; class?: ClassValue } = $props()
</script>

{#snippet stat(value: string, label: string, color: string | null = null)}
  <div class="rounded-md bg-surface py-2">
    <div class="text-[15px] font-semibold text-fg" style:color>{value || '–'}</div>
    <div class="text-[10px] tracking-wider text-faint uppercase">{label}</div>
  </div>
{/snippet}

<div class={['tabular grid grid-cols-3 gap-1.5 text-center', className]}>
  {@render stat(formatBpm(bpm), 'BPM')}
  {@render stat(musicalKey, 'Key', keyColor(musicalKey))}
  {@render stat(formatDuration(duration), 'Time')}
</div>
