<script lang="ts">
  import { getApp } from '$lib/context'
  import { playOnlyKeys } from '$lib/deck/keys'
  import type { MixerLayoutId } from '$lib/mix/prefs.svelte'
  import { Mixer } from '$lib/mixer.svelte'
  import type { Player } from '$lib/player.svelte'
  import type { Track } from '$lib/types'
  import SimpleMixer from '$lib/components/mix/SimpleMixer.svelte'
  import DeckControls from '$lib/components/mix/DeckControls.svelte'
  import EqMixer from '$lib/components/mix/EqMixer.svelte'
  import MixDeck from '$lib/components/mix/MixDeck.svelte'
  import LibraryBrowser from '$lib/components/LibraryBrowser.svelte'
  import type { ModeProps } from './types'

  /** Two decks either side of the mixer, to hear how a transition will sound. */
  let { players, actions, inspectorOpen }: ModeProps = $props()

  const { decks, keybinds } = getApp()
  // svelte-ignore state_referenced_locally
  const [a, b] = players
  const mixer = new Mixer(a, b, decks.mixPrefs)

  const MIXER_COMPONENTS: Record<MixerLayoutId, typeof SimpleMixer> = { simple: SimpleMixer, eq: EqMixer }
  const MixerLayout = $derived(MIXER_COMPONENTS[decks.mixPrefs.mixerLayoutId])

  $effect(() => keybinds.register(playOnlyKeys(a)))
  $effect(() => keybinds.register(playOnlyKeys(b), 'modified'))
  $effect(() => keybinds.register({ 'mix.playBoth': () => mixer.toggle() }))
  $effect(() => {
    decks.mixMaster = mixer.master
    return () => {
      if (decks.mixMaster === mixer.master) decks.mixMaster = null
    }
  })

  function load(track: Track): void {
    const target = decks.focused === b ? b : a
    void target.load(track)
    const other = target === a ? b : a
    if (!other.track) decks.focus(other)
  }
</script>

{#snippet deck(player: Player)}
  <MixDeck
    {player}
    {mixer}
    focused={decks.focused === player}
    onfocus={() => decks.focus(player)}
    onedit={actions.openInEdit}
  />
{/snippet}

<div class="flex shrink-0 gap-2 border-b border-line-soft bg-bg p-2">
  {@render deck(a)}
  <div class="flex w-48 shrink-0 flex-col gap-2">
    <DeckControls {mixer} />
    <section
      class="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-line-soft bg-surface px-4 py-3"
      aria-label="Mixer"
    >
      <MixerLayout {mixer} />
    </section>
  </div>
  {@render deck(b)}
</div>
<LibraryBrowser {actions} {inspectorOpen} onactivate={load} settingsPrefix="mix." />
