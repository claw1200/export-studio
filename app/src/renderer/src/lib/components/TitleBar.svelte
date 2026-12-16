<script lang="ts">
  import {
    RefreshCw,
    Search,
    X,
    PanelRight,
    Lock,
    LockOpen,
    Settings,
    Volume1,
    Volume2,
    VolumeX,
    FilePlus,
    FolderInput,
    Import,
    Magnet,
    Metronome
  } from '@lucide/svelte'
  import { getApp } from '$lib/context'
  import { METRONOME_LEVEL, METRONOME_SOUND, METRONOME_SOUND_CHOICES } from '$lib/deck/metronome.svelte'
  import { QUANTISE_STEP, QUANTISE_STEP_CHOICES } from '$lib/deck/prefs.svelte'
  import { formatLevel } from '$lib/format'
  import { chordLabel, shortcutHint } from '$lib/keymap'
  import type { MenuRequest } from '$lib/menu'
  import ContextMenu from './ContextMenu.svelte'
  import HeaderToggle from './HeaderToggle.svelte'
  import QuickSetting from './QuickSetting.svelte'
  import RangeSlider from './RangeSlider.svelte'
  import ChoicePicker from './settings/ChoicePicker.svelte'
  import SettingsDialog from './settings/SettingsDialog.svelte'
  import type { SettingsSection } from './settings/sections'

  let {
    modes = [],
    mode,
    onmode,
    inspectorToggle = true,
    metronomeToggle = false,
    inspectorOpen = $bindable(true),
    searchInput = $bindable(),
    settings = $bindable(null)
  }: {
    /** The modes to switch between. The switcher only shows when there is more than one. */
    modes?: readonly { id: string; label: string }[]
    mode?: string
    onmode?: (id: string) => void
    /** The current mode has an info panel to toggle. */
    inspectorToggle?: boolean
    metronomeToggle?: boolean
    inspectorOpen: boolean
    searchInput?: HTMLInputElement
    settings?: SettingsSection | null
  } = $props()

  const { library, decks, keybinds } = getApp()
  const output = decks.output
  const prefs = decks.prefs
  const metronome = decks.metronome
  const silent = $derived(output.muted || output.volume === 0)
  const volumeLevel = $derived(formatLevel(output.volume))
  const isMac = window.api.platform === 'darwin'
  let importMenu = $state<MenuRequest | null>(null)

  $effect(() =>
    keybinds.register({
      'app.settings': () => (settings = 'general'),
      'library.import': () => void library.chooseImport('files')
    })
  )

  $effect(() =>
    window.api.onMenu((command) => {
      if (command === 'settings') settings = 'general'
      else void library.chooseImport(command === 'import.folder' ? 'folder' : 'files')
    })
  )

  function openImportMenu(e: MouseEvent): void {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const shortcut = keybinds.bindings['library.import'][0]
    importMenu = {
      x: rect.left,
      y: rect.bottom + 4,
      label: 'Import',
      items: [
        {
          label: 'Import tracks…',
          icon: FilePlus,
          shortcut: shortcut ? chordLabel(shortcut) : undefined,
          onselect: () => void library.chooseImport('files')
        },
        { label: 'Import folder…', icon: FolderInput, onselect: () => void library.chooseImport('folder') }
      ]
    }
  }

  const snapshotLabel = $derived(
    library.info?.snapshotTime
      ? new Date(library.info.snapshotTime * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : ''
  )
  const writeBlocked = $derived(!library.writable && !!library.info?.rekordboxRunning)
  const lockTitle = $derived(
    library.lockError
      ? library.lockError
      : library.writable
        ? 'Editing the library. Lock to return to a read-only snapshot.'
        : writeBlocked
          ? 'Close rekordbox to edit the library'
          : 'Unlock to edit the library'
  )

  function toggleLock(): void {
    const on = !library.writable
    void library.setWritable(on).then((changed) => {
      if (changed) void decks.refreshDetail()
    })
  }
</script>

{#snippet quantiseSettings()}
  <QuickSetting label="Snap to">
    <ChoicePicker
      label={QUANTISE_STEP.label}
      options={QUANTISE_STEP_CHOICES}
      current={prefs.quantiseStep}
      onpick={(step) => prefs.setQuantiseStep(step)}
      fillWidth
    />
  </QuickSetting>
{/snippet}

{#snippet metronomeSettings()}
  <QuickSetting label="Sound">
    <ChoicePicker
      label={METRONOME_SOUND.label}
      options={METRONOME_SOUND_CHOICES}
      current={metronome.sound}
      onpick={(sound) => metronome.setSound(sound)}
      fillWidth
    />
  </QuickSetting>
  <QuickSetting label="Level" value={formatLevel(metronome.linearGain)}>
    <RangeSlider
      class="w-full"
      min={0}
      max={1}
      step={0.01}
      value={metronome.linearGain}
      label={METRONOME_LEVEL.label}
      valueText={formatLevel(metronome.linearGain)}
      onchange={(gain) => metronome.setLinearGain(gain)}
    />
  </QuickSetting>
{/snippet}

{#if settings}
  <SettingsDialog initialSection={settings} onclose={() => (settings = null)} />
{/if}

{#if importMenu}
  <ContextMenu menu={importMenu} onclose={() => (importMenu = null)} />
{/if}

<header
  class={[
    'drag relative z-20 flex h-10 shrink-0 items-center gap-3 border-b border-line-soft bg-bg pr-3',
    isMac ? 'pl-[84px]' : 'pl-3 pr-[150px]'
  ]}
>
  {#if modes.length > 1}
    <div class="no-drag flex shrink-0 items-center rounded-md bg-surface p-0.5" role="radiogroup" aria-label="Mode">
      {#each modes as option (option.id)}
        <button
          class={[
            'h-6 rounded px-2.5 text-[12px] font-medium',
            option.id === mode ? 'bg-raised text-fg' : 'text-faint hover:text-muted'
          ]}
          role="radio"
          aria-checked={option.id === mode}
          onclick={() => onmode?.(option.id)}
        >
          {option.label}
        </button>
      {/each}
    </div>
  {/if}

  <div class="no-drag relative ml-4 w-full max-w-md">
    <Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" />
    <input
      bind:this={searchInput}
      bind:value={library.query}
      type="search"
      placeholder={library.listsTracks ? `Search ${library.sourceTitle}` : 'Search'}
      disabled={!library.listsTracks}
      spellcheck="false"
      class="h-7 w-full rounded-md border border-line bg-surface pr-7 pl-8 text-[12.5px] text-fg placeholder:text-faint focus:border-accent/60 disabled:opacity-50 [&::-webkit-search-cancel-button]:hidden"
      onkeydown={(e) => {
        if (e.key === 'Escape') {
          library.query = ''
          e.currentTarget.blur()
        }
      }}
    />
    {#if library.query}
      <button
        class="absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 place-items-center rounded text-faint hover:bg-hover hover:text-fg"
        onclick={() => (library.query = '')}
        aria-label="Clear search"
      >
        <X class="size-3" />
      </button>
    {/if}
  </div>

  <div class="ml-auto flex items-center gap-2">
    {#if library.changed}
      <button
        class="no-drag flex h-7 items-center gap-1.5 rounded-md bg-warn/15 px-2.5 text-[12px] font-medium text-warn hover:bg-warn/25"
        onclick={() => library.load(true)}
      >
        <RefreshCw class="size-3.5" />
        Refresh library
      </button>
    {:else if library.info && !library.writable}
      <button
        class="no-drag flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-faint hover:bg-hover hover:text-muted"
        title="Reload the read-only snapshot of {library.info.dbPath}"
        onclick={() => library.load(true)}
      >
        {snapshotLabel}
        <RefreshCw class={['size-3', library.status === 'loading' && 'animate-spin']} />
      </button>
    {/if}

    {#if library.info}
      <button
        class={[
          'no-drag flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium disabled:cursor-not-allowed disabled:opacity-50',
          library.writable
            ? 'bg-accent-soft text-accent hover:bg-accent/25'
            : 'text-faint hover:bg-hover hover:text-muted disabled:hover:bg-transparent disabled:hover:text-faint'
        ]}
        onclick={toggleLock}
        disabled={writeBlocked || library.switching}
        aria-pressed={library.writable}
        title={lockTitle}
      >
        {#if library.switching}
          <RefreshCw class="size-3 animate-spin" />
        {:else if library.writable}
          <LockOpen class="size-3" />
        {:else}
          <Lock class="size-3" />
        {/if}
        {library.writable ? 'Editing' : 'Edit'}
      </button>
      <button
        class="no-drag flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-faint hover:bg-hover hover:text-muted disabled:opacity-50 disabled:hover:bg-transparent"
        onclick={openImportMenu}
        disabled={library.importing}
        aria-haspopup="menu"
        aria-expanded={!!importMenu}
        title={library.writable ? 'Import tracks into the collection' : 'Unlock editing to import tracks'}
      >
        {#if library.importing}
          <RefreshCw class="size-3 animate-spin" />
        {:else}
          <Import class="size-3" />
        {/if}
        Import
      </button>
    {/if}

    {#if metronomeToggle}
      <HeaderToggle
        label="Metronome"
        icon={Metronome}
        on={metronome.on}
        title={(metronome.on ? 'Metronome on: clicks on every beat' : 'Metronome off') +
          shortcutHint(keybinds.bindings['edit.metronome'])}
        onflip={() => metronome.toggle()}
        quickSettings={metronomeSettings}
      />
    {/if}

    <HeaderToggle
      label="Quantise"
      icon={Magnet}
      on={prefs.quantise}
      title={(prefs.quantise
        ? 'Quantise on: cues, loops and scrubbing snap to the beat on every deck'
        : 'Quantise off: cues, loops and scrubbing land exactly where you put them') +
        shortcutHint(keybinds.bindings['deck.quantise'])}
      onflip={() => prefs.setQuantise(!prefs.quantise)}
      quickSettings={quantiseSettings}
    />

    <div class="no-drag flex h-7 items-center rounded-md pr-1.5">
      <button
        class="grid size-6 place-items-center rounded text-faint hover:bg-hover hover:text-fg"
        onclick={() => output.toggleMute()}
        aria-label={silent ? 'Unmute' : 'Mute'}
        aria-pressed={silent}
        title={silent ? 'Unmute' : 'Mute'}
      >
        {#if silent}
          <VolumeX class="size-3.5" />
        {:else if output.volume < 0.5}
          <Volume1 class="size-3.5" />
        {:else}
          <Volume2 class="size-3.5" />
        {/if}
      </button>
      <RangeSlider
        class="w-16"
        min={0}
        max={1}
        step={0.01}
        value={output.volume}
        label="Volume"
        valueText={volumeLevel}
        title="Volume {volumeLevel}"
        onchange={(volume) => output.setVolume(volume)}
      />
    </div>

    <button
      class={['no-drag grid size-7 place-items-center rounded-md hover:bg-hover', settings ? 'text-fg' : 'text-faint']}
      onclick={() => (settings = 'general')}
      aria-label="Settings"
      aria-expanded={!!settings}
      aria-haspopup="dialog"
      title="Settings"
    >
      <Settings class="size-4" />
    </button>

    {#if inspectorToggle}
      <button
        class={[
          'no-drag grid size-7 place-items-center rounded-md hover:bg-hover',
          inspectorOpen ? 'text-fg' : 'text-faint'
        ]}
        onclick={() => (inspectorOpen = !inspectorOpen)}
        aria-label="Toggle inspector"
        aria-pressed={inspectorOpen}
      >
        <PanelRight class="size-4" />
      </button>
    {/if}
  </div>
</header>
