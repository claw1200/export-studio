<script lang="ts">
  import type { Mixer } from '$lib/mixer.svelte'

  let { mixer }: { mixer: Mixer } = $props()
</script>

<button
  class={[
    'h-6 w-full rounded-md text-[10.5px] font-bold tracking-wider transition-colors',
    mixer.swapBass
      ? 'bg-accent-soft text-accent hover:brightness-110'
      : 'border border-line text-faint hover:bg-hover hover:text-muted'
  ]}
  aria-pressed={mixer.swapBass}
  title={mixer.swapBass
    ? 'Auto swap bass on: the deck being faded away from gives up its low end as the other comes in. Click to turn it off.'
    : 'Auto swap bass: cut the low end of the deck being faded away from as the other comes in'}
  onclick={() => mixer.setSwapBass(!mixer.swapBass)}>AUTO SWAP BASS</button
>
