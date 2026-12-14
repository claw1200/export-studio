<script lang="ts">
  import { getApp } from '$lib/context'
  import { chordLabel } from '$lib/keymap'
  import type { Mixer } from '$lib/mixer.svelte'
  import PlayButton from '../deck/PlayButton.svelte'

  let { mixer }: { mixer: Mixer } = $props()

  const { keybinds } = getApp()

  const playShortcut = $derived(keybinds.bindings['mix.playBoth'][0])
  const playTitle = $derived(
    (mixer.playing ? 'Stop both decks and return them to their cue points' : 'Play both decks together') +
      (playShortcut ? ` (${chordLabel(playShortcut)})` : '')
  )

  const masterLabel = $derived(mixer.label(mixer.master))
  const followerLabel = $derived(mixer.label(mixer.follower))
  const syncTitle = $derived(
    !mixer.canSync
      ? 'Load a track with a beatgrid on both decks to sync them'
      : mixer.synced
        ? `Deck ${followerLabel} follows deck ${masterLabel}. Click to stop syncing.`
        : `Sync deck ${followerLabel} to deck ${masterLabel}: match its tempo and line up the beats`
  )
</script>

<section
  class="flex items-center gap-3 rounded-lg border border-line-soft bg-surface px-4 py-3"
  aria-label="Deck controls"
>
  <div class="flex shrink-0 flex-col items-center gap-1">
    <PlayButton
      size="lg"
      stopsInsteadOfPausing
      playing={mixer.playing}
      disabled={!mixer.playable && !mixer.playing}
      onclick={() => mixer.toggle()}
      label={mixer.playing ? 'Stop' : 'Play'}
      title={playTitle}
    />
    <div class="text-[11px] font-medium text-faint">{mixer.playing ? 'Stop' : 'Play both'}</div>
  </div>
  <button
    class={[
      'h-7 min-w-0 flex-1 rounded-md text-[11px] font-bold tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-40',
      mixer.synced
        ? 'bg-accent text-on-accent hover:brightness-110'
        : 'border border-line text-muted hover:bg-hover hover:text-fg'
    ]}
    disabled={!mixer.canSync}
    aria-pressed={mixer.synced}
    title={syncTitle}
    onclick={() => mixer.setSynced(!mixer.synced)}>SYNC</button
  >
</section>
