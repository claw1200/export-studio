<script lang="ts">
  import { getApp } from '$lib/context'
  import { setDeckInfo, setPlayer } from '$lib/deck/context'
  import { deckKeys } from '$lib/deck/keys'
  import { useShortcut } from '$lib/deck/shortcut'
  import { PHRASE_EDITING } from '$lib/experiments/phraseEditing'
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
  import MemoryCueButtons from './deck/MemoryCueButtons.svelte'
  import LoopControls from './deck/LoopControls.svelte'
  import BeatJump from './deck/BeatJump.svelte'
  import TempoSteppers from './deck/TempoSteppers.svelte'
  import MasterTempoButton from './deck/MasterTempoButton.svelte'
  import DeckShell from './deck/DeckShell.svelte'
  import { Pencil } from '@lucide/svelte'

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

  function toggleGridEdit(): void {
    if (editingGrid) void saveGrid()
    else if (gridEditable) grid.begin()
  }

  function togglePhraseEdit(): void {
    if (editingPhrases) void phrases.save()
    else if (phrasesEditable) phrases.begin()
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
    (editingGrid
      ? 'Save the beatgrid'
      : deviceTrack
        ? DEVICE_TRACKS_READ_ONLY
        : !library.writable
          ? 'Unlock editing to change the beatgrid'
          : grid.canEdit
            ? 'Edit the beatgrid'
            : 'This track has no beatgrid') + shortcut('deck.gridEdit')
  )

  const phraseTitle = $derived(
    editingPhrases
      ? 'Save the phrases'
      : !library.writable
        ? 'Unlock editing to change the phrases'
        : 'Edit the phrases'
  )
</script>

{#snippet editButton(label: string, editing: boolean, editable: boolean, title: string, onclick: () => void)}
  <button
    class={[
      'flex items-center gap-1 rounded px-2 py-0.5 disabled:opacity-40',
      editing ? 'bg-accent-soft text-accent' : 'text-faint enabled:hover:text-muted'
    ]}
    disabled={!editing && !editable}
    aria-pressed={editing}
    {title}
    {onclick}
  >
    <Pencil class="size-3" />{label}
  </button>
{/snippet}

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
    <WaveformToolbar>
      <div
        class="flex rounded-md border border-line bg-bg/80 p-0.5 text-[10.5px] font-semibold backdrop-blur"
        role="group"
        aria-label="Edit"
      >
        {@render editButton('Grid', editingGrid, gridEditable, gridTitle, toggleGridEdit)}
        {#if PHRASE_EDITING.value || editingPhrases}
          {@render editButton('Phrases', editingPhrases, phrasesEditable, phraseTitle, togglePhraseEdit)}
        {/if}
      </div>
    </WaveformToolbar>
  {/snippet}
  {#if editingGrid && player.waveform}
    <TempoLane />
  {/if}

  <div class="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2.5 px-4 py-3">
    <Transport size="md" class="row-span-2 flex-col" />
    <!-- Contained so a long title can't widen the column past the utilities below it. -->
    <TrackInfo size="lg" class="contain-inline-size" />
    <div class="relative h-[52px] overflow-hidden rounded bg-wave">
      <WaveformOverview />
    </div>

    <div class="flex items-center gap-3">
      <div class="flex items-center gap-1">
        <TempoSteppers />
        <MasterTempoButton rememberAsDefault />
      </div>
      <LoopControls />
      <BeatJump />
    </div>

    <div class="flex justify-center">
      {#if editingGrid}
        <GridEditorBar onsave={saveGrid} />
      {:else if editingPhrases}
        <PhraseEditorBar />
      {:else}
        <div class="flex min-w-0 items-center gap-3">
          <HotCueBar />
          <MemoryCueButtons />
        </div>
      {/if}
    </div>
  </div>
</DeckShell>
