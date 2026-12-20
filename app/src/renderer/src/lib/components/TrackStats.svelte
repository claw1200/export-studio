<script lang="ts">
  import { formatBpm, formatDuration, keyColor } from '$lib/format'

  type Seconds = number

  let { bpm, musicalKey, duration }: { bpm: number; musicalKey: string; duration: Seconds } = $props()
</script>

{#snippet stat(value: string, label: string, color: string | null = null)}
  <div class="rounded-md bg-surface py-2">
    <div class="text-[15px] font-semibold text-fg" style:color>{value || '–'}</div>
    <div class="text-[10px] tracking-wider text-faint uppercase">{label}</div>
  </div>
{/snippet}

<div class="tabular mt-3 grid grid-cols-3 gap-1.5 text-center">
  {@render stat(formatBpm(bpm), 'BPM')}
  {@render stat(musicalKey, 'Key', keyColor(musicalKey))}
  {@render stat(formatDuration(duration), 'Time')}
</div>
