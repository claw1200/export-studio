<script lang="ts">
  import { getApp } from '$lib/context'
  import { setDeckInfo, setPlayer } from '$lib/deck/context'
  import { deckKeys } from '$lib/deck/keys'
  import { useShortcut } from '$lib/deck/shortcut'
  import type { Player } from '$lib/player.svelte'
  import { DEVICE_TRACKS_READ_ONLY, isDeviceTrack } from '$lib/trackIds'
  import WaveformOverview from './WaveformOverview.svelte'
  import WaveformToolbar from './deck/WaveformToolbar.svelte'
  import GridEditorBar from './deck/GridEditorBar.svelte'
  import PhraseEditorBar from './deck/PhraseEditorBar.svelte'
  import TempoLane from './deck/TempoLane.svelte'
  import TrackInfo from './deck/TrackInfo.svelte'
  import Transport from './deck/Transport.svelte'
  import HotCueBar from './deck/HotCueBar.svelte'
  import LoopControls from './deck/LoopControls.svelte'
  import TempoSteppers from './deck/TempoSteppers.svelte'
  import MasterTempoButton from './deck/MasterTempoButton.svelte'
  import DeckShell from './deck/DeckShell.svelte'
  import { segmentGroup, segmentButton } from './deck/segment'

  // Fixed for the component's life: key the deck on it to swap.
  let { player }: { player: Player } = $props()

  const { library, decks, keybinds } = getApp()
  // svelte-ignore state_referenced_locally
  setPlayer(player)
  setDeckInfo({ label: null, modifiedKeys: false })
  const shortcut = useShortcut()
  // svelte-ignore state_referenced_locally
  const grid = player.grid
  const ownsKeyboard = $derived(decks.focused === player)

  // svelte-ignore state_referenced_locally
  const phrases = player.phrases
  const editingGrid = $derived(grid.editing)
  const editingPhrases = $derived(phrases.editing)
  const deviceTrack = $derived(isDeviceTrack(player.track?.id))
  const gridEditable = $derived(library.writable && grid.canEdit && !deviceTrack && !editingPhrases)
  const phrasesEditable = $derived(library.writable && phrases.canEdit && !deviceTrack && !editingGrid)

  $effect(() => {
    if (editingGrid && !gridEditable) grid.cancel()
  })

  $effect(() => {
    if (editingPhrases && !phrasesEditable) phrases.cancel()
  })

  async function saveGrid(): Promise<void> {
    await grid.save()
    const saved = player.track
    if (saved && !grid.editing) library.setTrackBpm(saved.id, saved.bpm)
  }

  function beginGridEdit(): void {
    if (!editingGrid && gridEditable) grid.begin()
  }

  function toggleGridEdit(): void {
    if (editingGrid) void saveGrid()
    else beginGridEdit()
  }

  $effect(() => {
    if (!ownsKeyboard) return undefined
    return keybinds.register({ ...deckKeys(player), 'deck.gridEdit': toggleGridEdit })
  })

  $effect(() => {
    if (!ownsKeyboard || !editingGrid) return undefined
    return keybinds.register({
      'grid.addFlag': () => grid.addFlagAtPlayhead(),
      'grid.previousFlag': () => grid.jumpToFlag(-1),
      'grid.nextFlag': () => grid.jumpToFlag(1),
      'grid.undo': () => grid.undo(),
      'grid.redo': () => grid.redo()
    })
  })

  const gridTitle = $derived(
    (deviceTrack
      ? DEVICE_TRACKS_READ_ONLY
      : !library.writable
        ? 'Unlock editing to change the beatgrid'
        : grid.canEdit
          ? 'Edit the beatgrid'
          : 'This track has no beatgrid') + shortcut('deck.gridEdit')
  )
</script>

<svelte:window
  onkeydown={(e) => {
    if (!ownsKeyboard || e.key !== 'Escape' || e.defaultPrevented) return
    if (grid.selectedFlagId != null) grid.select(null)
    else if (editingGrid && !player.editing) grid.cancel()
    else if (editingPhrases && !player.editing) phrases.cancel()
  }}
/>

<DeckShell
  class="shrink-0 border-b border-line-soft bg-surface"
  waveformClass={editingGrid && player.waveform ? 'h-[114px]' : 'h-[136px]'}
  emptyMessage="Select a track, or drag one here, to view its waveform"
  onload={(track) => {
    decks.focus(player)
    void player.load(track)
  }}
>
  {#snippet waveformOverlay()}
    <WaveformToolbar />
  {/snippet}
  {#if editingGrid && player.waveform}
    <TempoLane />
  {/if}

  <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 px-4 py-3">
    <div class="flex items-center gap-3">
      <Transport class="flex-col" />
      <TrackInfo size="lg" class="min-w-[360px] flex-1" />
    </div>
    <div class="relative h-[52px] overflow-hidden rounded bg-wave">
      <WaveformOverview />
    </div>

    <div class="flex items-center gap-3">
      <LoopControls />
      <div class="flex shrink-0 items-center gap-1">
        <TempoSteppers />
        <MasterTempoButton rememberAsDefault />
      </div>
    </div>
    <div class="flex items-center gap-3">
      <div class={segmentGroup} role="group" aria-label="Hot cues, beatgrid or phrases">
        <button
          class={segmentButton(!editingGrid && !editingPhrases, 'accent')}
          aria-pressed={!editingGrid && !editingPhrases}
          title={editingGrid
            ? 'Save the beatgrid and go back to the hot cues'
            : editingPhrases
              ? 'Save the phrases and go back to the hot cues'
              : 'Hot cues'}
          onclick={() => {
            if (editingGrid) void saveGrid()
            else if (editingPhrases) void phrases.save()
          }}>CUES</button
        >
        <button
          class={segmentButton(editingGrid, 'accent')}
          disabled={!editingGrid && !gridEditable}
          aria-pressed={editingGrid}
          title={editingGrid ? 'Editing the beatgrid' : gridTitle}
          onclick={beginGridEdit}>GRID</button
        >
        {#if decks.prefs.showPhrases || editingPhrases}
          <button
            class={segmentButton(editingPhrases, 'accent')}
            disabled={!editingPhrases && !phrasesEditable}
            aria-pressed={editingPhrases}
            title={editingPhrases
              ? 'Editing the phrases'
              : !library.writable
                ? 'Unlock editing to change the phrases'
                : 'Edit the phrases (developer option)'}
            onclick={() => {
              if (!editingPhrases && phrasesEditable) phrases.begin()
            }}>PHRASE</button
          >
        {/if}
      </div>
      <div class="flex min-w-0 flex-1 justify-center">
        {#if editingGrid}
          <GridEditorBar onsave={saveGrid} />
        {:else if editingPhrases}
          <PhraseEditorBar />
        {:else}
          <HotCueBar class="w-full max-w-[618px]" />
        {/if}
      </div>
    </div>
  </div>
</DeckShell>
