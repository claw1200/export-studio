<script lang="ts">
  import { EQ_BANDS, type EqBand } from '$lib/mix/eq'
  import type { Mixer } from '$lib/mixer.svelte'
  import type { Player } from '$lib/player.svelte'
  import Crossfader from './Crossfader.svelte'
  import EqKnob from './EqKnob.svelte'
  import SwapBassButton from './SwapBassButton.svelte'

  let { mixer }: { mixer: Mixer } = $props()
</script>

{#snippet knob(player: Player, band: EqBand, bandLabel: string)}
  <EqKnob
    name="Deck {mixer.label(player)} {bandLabel.toLowerCase()}"
    position={mixer.eqKnob(player, band)}
    onturn={mixer.swapDrivesKnob(band) ? undefined : (position) => mixer.setEq(player, band, position)}
  />
{/snippet}

<div class="grid w-full grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-x-2 gap-y-1">
  <span class="text-[11px] font-semibold text-faint">A</span>
  <span></span>
  <span class="text-[11px] font-semibold text-faint">B</span>
  {#each EQ_BANDS as band (band.id)}
    {@render knob(mixer.a, band.id, band.label)}
    <span class="text-[9px] font-semibold tracking-wide text-faint uppercase">{band.label}</span>
    {@render knob(mixer.b, band.id, band.label)}
  {/each}
</div>
<SwapBassButton {mixer} />
<Crossfader {mixer} />
