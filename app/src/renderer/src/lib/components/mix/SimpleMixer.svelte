<script lang="ts">
  import type { Mixer } from '$lib/mixer.svelte'
  import Crossfader from './Crossfader.svelte'
  import EqKnob from './EqKnob.svelte'
  import AutoEqButton from './AutoEqButton.svelte'

  let { mixer }: { mixer: Mixer } = $props()
</script>

<Crossfader {mixer} />
<AutoEqButton {mixer} />
<div class="flex w-full justify-around">
  {#each [mixer.a, mixer.b] as player (player)}
    {@const label = mixer.label(player)}
    <EqKnob
      name="Deck {label} low"
      caption="Low {label}"
      position={mixer.eqKnob(player, 'low')}
      active={mixer.swapBass}
    />
  {/each}
</div>
