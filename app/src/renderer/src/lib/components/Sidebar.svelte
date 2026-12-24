<script lang="ts">
  import { isDeviceTrack } from '$lib/trackIds'
  import { SvelteSet } from 'svelte/reactivity'
  import {
    Library as LibraryIcon,
    Bookmark,
    ListMusic,
    ListPlus,
    Folder,
    FolderOpen,
    FolderPlus,
    Sparkles,
    History,
    Tag,
    ChevronRight,
    Pencil,
    Plus,
    Trash2,
    HardDrive,
    FilePlus,
    FolderInput,
    FolderSearch,
    ListFilter,
    Copy,
    Eject,
    FolderSync,
    Settings2,
    LoaderCircle
  } from '@lucide/svelte'
  import { getApp } from '$lib/context'
  import { droppedPaths, isFileDrag } from '$lib/library/drop'
  import { PLAYLIST_TREE_DRAG_TYPE } from '$lib/library.svelte'
  import { buildTree, type TreeNode } from '$lib/library/tree'
  import { menuAt, SEPARATOR, tidy, type MenuEntry, type MenuRequest } from '$lib/menu'
  import { enabledPlugins } from '$lib/plugins/registry'
  import { exportZipEntry, membershipIcon, unlockEntry } from '$lib/trackMenu'
  import type { Source, View, Volume } from '$lib/types'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import ContextMenu from './ContextMenu.svelte'
  import CueStyleDialog from './CueStyleDialog.svelte'
  import DeviceSettingsDialog from './DeviceSettingsDialog.svelte'
  import ImportDialog from './ImportDialog.svelte'
  import SidebarRow from './SidebarRow.svelte'
  import SidebarSection from './SidebarSection.svelte'
  import SyncDialog from './SyncDialog.svelte'
  import ViewDialog from './ViewDialog.svelte'

  let { onsource }: { onsource?: () => void } = $props()

  const { library, decks, audition } = getApp()
  let showingCueStyle = $state(false)

  let ejectingId = $state<string | null>(null)
  let deviceSettingsId = $state<string | null>(null)

  function trackOnVolume(trackId: string | null | undefined, volumeId: string): boolean {
    if (!isDeviceTrack(trackId)) return false
    const body = trackId.slice(4)
    const split = body.lastIndexOf(':')
    if (split <= 0) return false
    try {
      return decodeURIComponent(body.slice(0, split)) === volumeId
    } catch {
      return false
    }
  }

  async function ejectVolume(volume: Volume): Promise<void> {
    if (library.syncing || ejectingId) return
    ejectingId = volume.id
    if (trackOnVolume(audition.trackId, volume.id)) audition.stop()
    decks.ejectWhere((id) => trackOnVolume(id, volume.id))
    try {
      await library.ejectDevice(volume.id)
    } catch (e) {
      library.notify((e as Error).message, 'error')
    } finally {
      if (ejectingId === volume.id) ejectingId = null
    }
  }

  function setSource(source: Source): void {
    library.setSource(source)
    onsource?.()
  }

  const expanded = new SvelteSet<string>()
  const collapsedSections = new SvelteSet<string>(['histories'])
  let treeDragId = $state<string | null>(null)
  let treeDrop = $state<{ key: string; placement: 'before' | 'after' | 'inside' } | null>(null)

  type SourceType = 'playlist' | 'history' | 'tag'

  function toggle(id: string): void {
    if (expanded.has(id)) expanded.delete(id)
    else expanded.add(id)
  }

  function toggleSection(id: string): void {
    if (collapsedSections.has(id)) collapsedSections.delete(id)
    else collapsedSections.add(id)
  }

  function sectionOpen(id: string): boolean {
    return !collapsedSections.has(id) || (id === 'playlists' && !!library.renamingId)
  }

  function open(type: SourceType, node: TreeNode): void {
    if (node.kind === 'folder') toggle(`${type}:${node.id}`)
    else setSource({ type, id: node.id } as Source)
  }

  const EXPAND_DELAY = 600
  let dropKey = $state<string | null>(null)
  let expandKey: string | null = null
  let expandTimer: ReturnType<typeof setTimeout> | undefined

  function accepts(type: SourceType, node: TreeNode): boolean {
    return (type === 'playlist' && node.kind === 'playlist') || (type === 'tag' && node.kind === 'tag')
  }

  function isPlaylistTreeDrag(e: DragEvent): boolean {
    return !!e.dataTransfer?.types.includes(PLAYLIST_TREE_DRAG_TYPE)
  }

  function playlistDragStart(e: DragEvent, type: SourceType, node: TreeNode): void {
    if (type !== 'playlist') return
    if (!library.writable) {
      e.preventDefault()
      return
    }
    treeDragId = node.id
    const transfer = e.dataTransfer
    if (!transfer) return
    transfer.effectAllowed = 'move'
    transfer.setData(PLAYLIST_TREE_DRAG_TYPE, node.id)
  }

  function playlistDragEnd(): void {
    treeDragId = null
    treeDrop = null
  }

  function playlistMoveTarget(
    e: DragEvent,
    node: TreeNode
  ): { parent: string; index: number; placement: 'before' | 'after' | 'inside' } | null {
    const draggedId = treeDragId ?? e.dataTransfer?.getData(PLAYLIST_TREE_DRAG_TYPE)
    if (!draggedId || draggedId === node.id) return null
    const bounds = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const position = (e.clientY - bounds.top) / bounds.height
    const placement =
      node.kind === 'folder' && position >= 0.25 && position <= 0.75 ? 'inside' : position < 0.5 ? 'before' : 'after'
    const parent = placement === 'inside' ? node.id : node.parentId
    const siblings = library.playlists
      .filter((item) => item.parentId === parent && item.id !== draggedId)
      .sort((a, b) => a.seq - b.seq)
    const targetIndex = siblings.findIndex((item) => item.id === node.id)
    const index = placement === 'inside' ? siblings.length : targetIndex + Number(placement === 'after')
    if (targetIndex < 0 && placement !== 'inside') return null
    return { parent, index, placement }
  }

  function expandSoon(key: string, expand: () => void): void {
    if (expandKey === key) return
    clearTimeout(expandTimer)
    expandKey = key
    expandTimer = setTimeout(() => {
      expandKey = null
      expand()
    }, EXPAND_DELAY)
  }

  function cancelExpand(key: string): void {
    if (expandKey !== key) return
    clearTimeout(expandTimer)
    expandKey = null
  }

  function addsTracks(e: DragEvent): boolean {
    return !library.dragging && (isFileDrag(e) || !!library.incoming)
  }

  function addDropped(e: DragEvent, playlistId: string | null): void {
    e.preventDefault()
    if (library.incoming) library.incoming.addTo(playlistId)
    else void library.importFiles(droppedPaths(e), playlistId)
  }

  function dragOver(e: DragEvent, type: SourceType, node: TreeNode): void {
    if (isPlaylistTreeDrag(e)) {
      if (type !== 'playlist' || !library.writable) return
      const target = playlistMoveTarget(e, node)
      if (!target) return
      const key = `${type}:${node.id}`
      if (target.placement === 'inside' && node.kind === 'folder' && !expanded.has(key)) {
        expandSoon(key, () => expanded.add(key))
      }
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
      treeDrop = { key, placement: target.placement }
      return
    }
    const adds = addsTracks(e)
    if (!library.dragging && !adds) return
    const key = `${type}:${node.id}`
    if (node.kind === 'folder' && !expanded.has(key)) expandSoon(key, () => expanded.add(key))
    if (adds ? type !== 'playlist' || node.kind !== 'playlist' : !accepts(type, node)) return
    if (!library.writable) {
      library.notify(
        adds
          ? 'Unlock editing to import tracks'
          : `Unlock editing to add tracks to ${type === 'tag' ? 'tags' : 'playlists'}`
      )
      return
    }
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    dropKey = key
  }

  function collectionDragOver(e: DragEvent): void {
    if (!addsTracks(e)) return
    if (!library.writable) {
      library.notify('Unlock editing to import tracks')
      return
    }
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    dropKey = 'collection'
  }

  function collectionDrop(e: DragEvent): void {
    dropKey = null
    if (!addsTracks(e) || !library.writable) return
    addDropped(e, null)
  }

  function cuePaletteMenu(e: MouseEvent): void {
    e.preventDefault()
    const empty = !library.cuePalette.ids.length
    menu = menuAt(e, 'Cue Palette', [
      { label: 'What it learns…', icon: Sparkles, disabled: empty, onselect: () => (showingCueStyle = true) },
      SEPARATOR,
      { label: 'Clear', icon: Trash2, danger: true, disabled: empty, onselect: () => library.cuePalette.clear() }
    ])
  }

  function cuePaletteDragOver(e: DragEvent): void {
    if (!library.dragging) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    dropKey = 'cuePalette'
  }

  function cuePaletteDrop(e: DragEvent): void {
    dropKey = null
    const ids = library.dragging?.filter((id) => !isDeviceTrack(id))
    if (!ids?.length) return
    e.preventDefault()
    library.cuePalette.add(ids)
  }

  function importItems(): MenuEntry[] {
    const locked = !library.writable
    return [
      { label: 'Import tracks…', icon: FilePlus, disabled: locked, onselect: () => void library.chooseImport('files') },
      {
        label: 'Import folder…',
        icon: FolderInput,
        disabled: locked,
        onselect: () => void library.chooseImport('folder')
      }
    ]
  }

  function collectionMenu(e: MouseEvent): void {
    e.preventDefault()
    menu = menuAt(
      e,
      'Collection',
      tidy([...importItems(), !library.writable && SEPARATOR, !library.writable && unlockEntry(library, decks)])
    )
  }

  function dragLeave(e: DragEvent, key: string): void {
    const into = e.relatedTarget
    if (into instanceof Node && (e.currentTarget as HTMLElement).contains(into)) return
    if (dropKey === key) dropKey = null
    if (treeDrop?.key === key) treeDrop = null
    cancelExpand(key)
  }

  function drop(e: DragEvent, type: SourceType, node: TreeNode): void {
    dropKey = null
    if (isPlaylistTreeDrag(e)) {
      const draggedId = treeDragId ?? e.dataTransfer?.getData(PLAYLIST_TREE_DRAG_TYPE)
      const target = playlistMoveTarget(e, node)
      if (!draggedId || !target || type !== 'playlist' || !library.writable) return
      e.preventDefault()
      treeDrop = null
      void library.movePlaylistTree(draggedId, target.parent, target.index)
      return
    }
    if (addsTracks(e)) {
      if (type !== 'playlist' || node.kind !== 'playlist' || !library.writable) return
      addDropped(e, node.id)
      return
    }
    const ids = library.dragging
    if (!ids || !library.writable || !accepts(type, node)) return
    e.preventDefault()
    if (type === 'playlist') void library.addToPlaylist(node.id, ids)
    else void library.setTag(node.id, ids, true)
  }

  let menu = $state<MenuRequest | null>(null)
  let deleting = $state<TreeNode | null>(null)
  let syncing = $state<{ playlistId: string; volumeId: string } | null>(null)
  let importing = $state<string | null>(null)
  let viewDialog = $state<View | 'new' | null>(null)
  let deletingView = $state<View | null>(null)

  const VIEW_ICONS = { tracks: ListFilter, files: FolderSearch, duplicates: Copy } satisfies Record<
    View['type'],
    typeof ListFilter
  >

  function viewsMenu(e: MouseEvent): void {
    e.preventDefault()
    menu = menuAt(e, 'Views', [{ label: 'New view', icon: Plus, onselect: () => (viewDialog = 'new') }])
  }

  function viewMenu(e: MouseEvent, view: View): void {
    e.preventDefault()
    menu = menuAt(e, 'View', [
      exportZipEntry(library, () => void library.exportViewZip(view)),
      SEPARATOR,
      { label: 'Edit', icon: Pencil, onselect: () => (viewDialog = view) },
      { label: 'Delete', icon: Trash2, danger: true, onselect: () => (deletingView = view) }
    ])
  }

  function create(parentId: string, folder: boolean): void {
    if (parentId !== 'root') expanded.add(`playlist:${parentId}`)
    collapsedSections.delete('playlists')
    void library.createPlaylist(parentId, folder)
  }

  function createItems(parentId: string): MenuEntry[] {
    const locked = !library.writable
    return [
      { label: 'New playlist', icon: ListPlus, disabled: locked, onselect: () => create(parentId, false) },
      { label: 'New folder', icon: FolderPlus, disabled: locked, onselect: () => create(parentId, true) }
    ]
  }

  function sectionMenu(e: MouseEvent): void {
    e.preventDefault()
    menu = menuAt(
      e,
      'Playlists',
      tidy([...createItems('root'), !library.writable && SEPARATOR, !library.writable && unlockEntry(library, decks)])
    )
  }

  function playlistMenu(e: MouseEvent, node: TreeNode): void {
    e.preventDefault()
    const locked = !library.writable
    const isFolder = node.kind === 'folder'
    menu = menuAt(
      e,
      isFolder ? 'Folder' : 'Playlist',
      tidy([
        ...(isFolder ? [...createItems(node.id), SEPARATOR] : []),
        {
          label: 'Sync to…',
          icon: FolderSync,
          onselect: () => openSync(node.id, '')
        },
        exportZipEntry(library, () => void library.exportPlaylistZip(node)),
        SEPARATOR,
        { label: 'Rename', icon: Pencil, disabled: locked, onselect: () => (library.renamingId = node.id) },
        { label: 'Delete', icon: Trash2, danger: true, disabled: locked, onselect: () => (deleting = node) },
        locked && SEPARATOR,
        locked && unlockEntry(library, decks)
      ])
    )
  }

  function deleteMessage(node: TreeNode): string {
    const name = node.name || 'Untitled'
    if (node.kind === 'folder') {
      return `Delete the folder “${name}” and every playlist inside it? The tracks stay in your collection.`
    }
    return `Delete the playlist “${name}”? The tracks stay in your collection.`
  }

  function startRename(input: HTMLInputElement): void {
    input.focus()
    input.select()
    input.scrollIntoView({ block: 'nearest' })
  }

  function commitRename(node: TreeNode, value: string): void {
    if (library.renamingId === node.id) void library.renamePlaylist(node.id, value)
  }

  function renameKey(e: KeyboardEvent, node: TreeNode): void {
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      commitRename(node, e.currentTarget instanceof HTMLInputElement ? e.currentTarget.value : node.name)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      library.renamingId = null
    }
  }
  function openSync(playlistId: string, volumeId: string): void {
    void library.refreshDevices()
    syncing = { playlistId, volumeId }
  }

  function deviceMenu(e: MouseEvent, volume: Volume): void {
    e.preventDefault()
    menu = menuAt(e, 'Device', [
      { label: 'Sync…', icon: FolderSync, disabled: library.syncing, onselect: () => openSync('', volume.id) },
      {
        label: 'Import…',
        icon: FolderInput,
        disabled: library.syncing || !volume.hasLibrary,
        onselect: () => {
          void library.refreshDevices()
          importing = volume.id
        }
      },
      SEPARATOR,
      {
        label: 'Device settings...',
        icon: Settings2,
        disabled: library.syncing || ejectingId === volume.id,
        onselect: () => (deviceSettingsId = volume.id)
      },
      {
        label: 'Eject',
        icon: Eject,
        disabled: library.syncing || !volume.ejectable || ejectingId === volume.id,
        onselect: () => void ejectVolume(volume)
      }
    ])
  }

  async function toggleDevice(volumeId: string, hasLibrary: boolean): Promise<void> {
    const key = `device:${volumeId}`
    if (expanded.has(key)) {
      expanded.delete(key)
      return
    }
    if (hasLibrary) {
      try {
        await library.devicePlaylistTree(volumeId)
      } catch (e) {
        library.notify((e as Error).message, 'error')
        return
      }
    }
    expanded.add(key)
  }
</script>

{#snippet deviceTree(nodes: TreeNode[], volumeId: string, depth: number, history: boolean)}
  {#each nodes as node (node.id)}
    {@const key = `device-${history ? 'history' : 'playlist'}:${volumeId}:${node.id}`}
    {@const isFolder = node.kind === 'folder'}
    {@const isOpen = expanded.has(key)}
    {@const source = (
      history
        ? { type: 'device', volumeId, playlistId: null, historyId: node.id }
        : { type: 'device', volumeId, playlistId: node.id }
    ) as Source}
    {@const active = !isFolder && library.isSource(source)}
    <button
      class={[
        'flex h-7 w-full items-center gap-1.5 rounded-md pr-2 text-left text-[12.5px]',
        active ? 'selected-row' : 'text-muted hover:bg-hover hover:text-fg'
      ]}
      style:padding-left="{8 + depth * 14}px"
      onclick={() => (isFolder ? toggle(key) : setSource(source))}
    >
      {#if isFolder}
        <ChevronRight class={['size-3 shrink-0 text-faint transition-transform', isOpen && 'rotate-90']} />
        {#if isOpen}
          <FolderOpen class="size-3.5 shrink-0 text-faint" />
        {:else}
          <Folder class="size-3.5 shrink-0 text-faint" />
        {/if}
      {:else}
        <span class="w-3 shrink-0"></span>
        {#if history}
          <History class="size-3.5 shrink-0 text-faint" />
        {:else}
          <ListMusic class="size-3.5 shrink-0 text-faint" />
        {/if}
      {/if}
      <span class="min-w-0 flex-1 truncate">{node.name || 'Untitled'}</span>
      {#if !isFolder && node.count != null}
        <span class="tabular text-[11px] text-faint">{node.count}</span>
      {/if}
    </button>
    {#if isFolder && isOpen}
      {@render deviceTree(node.children, volumeId, depth + 1, history)}
    {/if}
  {/each}
{/snippet}

{#snippet icon(node: TreeNode, type: SourceType, isOpen: boolean)}
  {#if node.kind === 'folder'}
    <ChevronRight class={['size-3 shrink-0 text-faint transition-transform', isOpen && 'rotate-90']} />
    {#if isOpen}
      <FolderOpen class="size-3.5 shrink-0 text-faint" />
    {:else}
      <Folder class="size-3.5 shrink-0 text-faint" />
    {/if}
  {:else}
    {@const Mark =
      type === 'playlist' && node.kind === 'playlist' && library.dragging
        ? membershipIcon(library, node.id, library.dragging)
        : undefined}
    <span class="w-3 shrink-0"></span>
    {#if Mark}
      <Mark class="size-3.5 shrink-0 text-faint" />
    {:else if node.kind === 'smart'}
      <Sparkles class="size-3.5 shrink-0 text-accent/80" />
    {:else if type === 'history'}
      <History class="size-3.5 shrink-0 text-faint" />
    {:else if type === 'tag'}
      <Tag class="size-3.5 shrink-0 text-faint" />
    {:else}
      <ListMusic class="size-3.5 shrink-0 text-faint" />
    {/if}
  {/if}
{/snippet}

{#snippet tree(nodes: TreeNode[], type: SourceType, depth: number)}
  {#each nodes as node (node.id)}
    {@const key = `${type}:${node.id}`}
    {@const isFolder = node.kind === 'folder'}
    {@const isOpen = expanded.has(key)}
    {@const active = !isFolder && library.isSource({ type, id: node.id } as Source)}
    {#if type === 'playlist' && library.renamingId === node.id}
      <div
        class="flex h-7 w-full items-center gap-1.5 rounded-md bg-hover pr-1"
        style:padding-left="{8 + depth * 14}px"
      >
        {@render icon(node, type, isOpen)}
        <input
          {@attach startRename}
          value={node.name}
          spellcheck="false"
          aria-label="Playlist name"
          class="h-5.5 min-w-0 flex-1 rounded border border-accent/60 bg-bg px-1.5 text-[12.5px] text-fg"
          onkeydown={(e) => renameKey(e, node)}
          onblur={(e) => commitRename(node, e.currentTarget.value)}
        />
      </div>
    {:else}
      <button
        class={[
          'group relative flex h-7 w-full items-center gap-1.5 rounded-md pr-2 text-left text-[12.5px]',
          (treeDrop?.key === key && treeDrop.placement === 'inside') || dropKey === key
            ? 'bg-accent-soft text-fg ring-1 ring-accent/70 ring-inset'
            : active
              ? 'selected-row'
              : 'text-muted hover:bg-hover hover:text-fg'
        ]}
        style:padding-left="{8 + depth * 14}px"
        draggable={type === 'playlist' && library.writable}
        onclick={() => open(type, node)}
        oncontextmenu={type === 'playlist' ? (e) => playlistMenu(e, node) : undefined}
        ondragstart={(e) => playlistDragStart(e, type, node)}
        ondragend={playlistDragEnd}
        ondragover={(e) => dragOver(e, type, node)}
        ondragleave={(e) => dragLeave(e, key)}
        ondrop={(e) => drop(e, type, node)}
      >
        {#if treeDrop?.key === key && treeDrop.placement !== 'inside'}
          <span
            class={[
              'pointer-events-none absolute inset-x-1 z-10 h-px bg-accent',
              treeDrop.placement === 'before' ? 'top-0' : 'bottom-0'
            ]}
          ></span>
        {/if}
        {@render icon(node, type, isOpen)}
        <span class="min-w-0 flex-1 truncate">{node.name || 'Untitled'}</span>
        {#if !isFolder}
          {@const count = type === 'tag' ? (library.tagCounts.get(node.id) ?? 0) : node.count}
          {#if count != null}
            <span class="tabular text-[11px] text-faint group-hover:text-muted">{count}</span>
          {/if}
        {/if}
      </button>
    {/if}
    {#if isFolder && isOpen}
      {@render tree(node.children, type, depth + 1)}
    {/if}
  {/each}
{/snippet}

{#snippet section(id: string, title: string, nodes: TreeNode[], type: SourceType)}
  {#if nodes.length || type === 'playlist'}
    {@const sectionKey = `section:${id}`}
    <SidebarSection
      {title}
      open={sectionOpen(id)}
      ontoggle={() => toggleSection(id)}
      add={type === 'playlist' ? { label: 'New playlist or folder', onclick: sectionMenu } : undefined}
      onheadercontextmenu={type === 'playlist' ? sectionMenu : undefined}
      onheaderdragover={(e) => {
        if ((library.dragging || addsTracks(e)) && collapsedSections.has(id)) {
          expandSoon(sectionKey, () => collapsedSections.delete(id))
        }
      }}
      onheaderdragleave={(e) => dragLeave(e, sectionKey)}
    >
      {@render tree(nodes, type, 0)}
      {#if !nodes.length}
        <p class="px-2 py-1 text-[12px] text-faint">No playlists yet</p>
      {/if}
    </SidebarSection>
  {/if}
{/snippet}

<nav class="flex h-full w-full flex-col overflow-y-auto border-r border-line-soft bg-bg px-2 py-3">
  <SidebarRow
    icon={LibraryIcon}
    accentIcon
    label="Collection"
    count={library.collectionSize}
    active={library.source.type === 'collection'}
    dropTarget={dropKey === 'collection'}
    onclick={() => setSource({ type: 'collection' })}
    oncontextmenu={collectionMenu}
    ondragover={collectionDragOver}
    ondragleave={(e) => dragLeave(e, 'collection')}
    ondrop={collectionDrop}
  />
  <SidebarRow
    icon={Bookmark}
    accentIcon
    label="Cue Palette"
    title="The tracks auto cue learns your cue style from"
    count={library.cuePalette.ids.length}
    active={library.source.type === 'cuePalette'}
    dropTarget={dropKey === 'cuePalette'}
    onclick={() => setSource({ type: 'cuePalette' })}
    oncontextmenu={cuePaletteMenu}
    ondragover={cuePaletteDragOver}
    ondragleave={(e) => dragLeave(e, 'cuePalette')}
    ondrop={cuePaletteDrop}
  />

  <SidebarSection title="Devices" open={sectionOpen('devices')} ontoggle={() => toggleSection('devices')}>
    {#each library.devices as volume (volume.id)}
      {@const key = `device:${volume.id}`}
      {@const open = expanded.has(key)}
      {@const active = library.isSource({ type: 'device', volumeId: volume.id, playlistId: null })}
      <div
        class="flex h-7 items-center gap-1 rounded-md pr-2"
        class:selected-row={active && volume.hasLibrary}
        role="presentation"
        oncontextmenu={(e) => deviceMenu(e, volume)}
      >
        <button
          class="grid size-7 place-items-center text-faint hover:text-fg"
          aria-label={open ? `Collapse ${volume.name}` : `Expand ${volume.name}`}
          onclick={() => void toggleDevice(volume.id, volume.hasLibrary)}
        >
          <ChevronRight class={['size-3 transition-transform', open && 'rotate-90']} />
        </button>
        <button
          class={[
            'flex h-7 min-w-0 flex-1 items-center gap-1.5 text-left text-[12.5px]',
            active && volume.hasLibrary ? 'text-fg' : 'text-muted hover:text-fg'
          ]}
          disabled={!volume.hasLibrary}
          onclick={() => volume.hasLibrary && setSource({ type: 'device', volumeId: volume.id, playlistId: null })}
        >
          <HardDrive class="size-3.5 shrink-0 text-faint" />
          <span class="min-w-0 flex-1 truncate">{volume.name}</span>
          {#if !volume.hasLibrary}
            <span class="text-[11px] text-faint">Empty</span>
          {/if}
        </button>
        <button
          class="grid size-6 shrink-0 place-items-center rounded text-faint hover:bg-hover hover:text-fg disabled:opacity-40"
          aria-label="Sync {volume.name}"
          title={library.syncing ? 'Wait for the sync to finish' : `Sync ${volume.name}`}
          disabled={library.syncing}
          onclick={() => openSync('', volume.id)}
        >
          <FolderSync class="size-3.5" />
        </button>
        {#if volume.ejectable}
          <button
            class="grid size-6 shrink-0 place-items-center rounded text-faint hover:bg-hover hover:text-fg disabled:opacity-40"
            aria-label="Eject {volume.name}"
            title={library.syncing ? 'Wait for the sync to finish' : `Eject ${volume.name}`}
            disabled={library.syncing || ejectingId === volume.id}
            onclick={() => void ejectVolume(volume)}
          >
            {#if ejectingId === volume.id}
              <LoaderCircle class="size-3.5 animate-spin" />
            {:else}
              <Eject class="size-3.5" />
            {/if}
          </button>
        {/if}
      </div>
      {#if open && volume.hasLibrary}
        {@const histories = library.deviceHistories[volume.id] ?? []}
        {@const historiesKey = `device-histories:${volume.id}`}
        {@const historiesOpen = expanded.has(historiesKey)}
        {@render deviceTree(buildTree(library.devicePlaylists[volume.id] ?? []), volume.id, 1, false)}
        {#if histories.length}
          <button
            class="flex h-7 w-full items-center gap-1.5 rounded-md pr-2 pl-[22px] text-left text-[12.5px] text-muted hover:bg-hover hover:text-fg"
            onclick={() => toggle(historiesKey)}
          >
            <ChevronRight class={['size-3 shrink-0 text-faint transition-transform', historiesOpen && 'rotate-90']} />
            <History class="size-3.5 shrink-0 text-faint" />
            <span class="min-w-0 flex-1 truncate">Histories</span>
          </button>
          {#if historiesOpen}
            {@render deviceTree(buildTree(histories), volume.id, 2, true)}
          {/if}
        {/if}
      {/if}
    {:else}
      <p class="px-2 py-1 text-[12px] text-faint">No devices</p>
    {/each}
  </SidebarSection>

  <SidebarSection
    title="Views"
    open={sectionOpen('views')}
    ontoggle={() => toggleSection('views')}
    add={{ label: 'New view', onclick: () => (viewDialog = 'new') }}
    onheadercontextmenu={viewsMenu}
  >
    {#each library.views as view (view.id)}
      <SidebarRow
        icon={VIEW_ICONS[view.type]}
        label={view.name || 'Untitled'}
        active={library.isSource({ type: 'view', id: view.id })}
        onclick={() => setSource({ type: 'view', id: view.id })}
        oncontextmenu={(e) => viewMenu(e, view)}
      />
    {:else}
      <p class="px-2 py-1 text-[12px] text-faint">No views yet</p>
    {/each}
  </SidebarSection>

  {#each enabledPlugins() as plugin (plugin.id)}
    {#each plugin.sidebar ?? [] as { id, title, items } (id)}
      {@const sectionKey = `plugin:${plugin.id}:${id}`}
      <SidebarSection {title} open={sectionOpen(sectionKey)} ontoggle={() => toggleSection(sectionKey)}>
        {#each items as item (item.id)}
          {@const source: Source = { type: 'plugin', pluginId: plugin.id, itemId: item.id }}
          <SidebarRow
            icon={item.icon}
            label={item.title}
            active={library.isSource(source)}
            onclick={() => setSource(source)}
          />
        {/each}
      </SidebarSection>
    {/each}
  {/each}

  {@render section('playlists', 'Playlists', library.playlistTree, 'playlist')}
  {@render section('tags', 'My Tag', library.tagTree, 'tag')}
  {@render section('histories', 'Histories', library.historyTree, 'history')}
</nav>

{#if menu}
  <ContextMenu {menu} onclose={() => (menu = null)} />
{/if}

{#if showingCueStyle}
  <CueStyleDialog onclose={() => (showingCueStyle = false)} />
{/if}

{#if deleting}
  {@const node = deleting}
  <ConfirmDialog
    title={node.kind === 'folder' ? 'Delete folder' : 'Delete playlist'}
    message={deleteMessage(node)}
    confirmLabel="Delete"
    danger
    onconfirm={() => void library.deletePlaylist(node.id)}
    onclose={() => (deleting = null)}
  />
{/if}

{#if syncing}
  {@const target = syncing}
  <SyncDialog playlistId={target.playlistId} volumeId={target.volumeId} onclose={() => (syncing = null)} />
{/if}

{#if importing}
  <ImportDialog volumeId={importing} onclose={() => (importing = null)} />
{/if}

{#if deviceSettingsId}
  <DeviceSettingsDialog volumeId={deviceSettingsId} onclose={() => (deviceSettingsId = null)} />
{/if}

{#if viewDialog}
  <ViewDialog view={viewDialog === 'new' ? null : viewDialog} onclose={() => (viewDialog = null)} />
{/if}

{#if deletingView}
  {@const view = deletingView}
  <ConfirmDialog
    title="Delete view"
    message={`Delete the view “${view.name || 'Untitled'}”?`}
    confirmLabel="Delete"
    danger
    onconfirm={() => library.deleteView(view.id)}
    onclose={() => (deletingView = null)}
  />
{/if}
