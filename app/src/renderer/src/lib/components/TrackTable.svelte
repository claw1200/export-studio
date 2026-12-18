<script lang="ts">
  import { flushSync } from 'svelte'
  import { browserPreviews } from '$lib/browserPreview.svelte'
  import { cueSortsName } from '$lib/cueMenu'
  import { ipcErrorMessage } from '$lib/ipcError'
  import {
    BROWSER_COLUMNS_KEY,
    COLUMNS,
    rowFontSize,
    SHOWN_BY_DEFAULT,
    stackedRowHeight,
    trackColumns,
    type Column
  } from '$lib/browserColumns'
  import { ColumnLayout } from '$lib/columnLayout.svelte'
  import { getApp } from '$lib/context'
  import { api, artworkUrl } from '$lib/api'
  import { verdictForTrack, type Verdict } from '$lib/hardware/compatibility'
  import { formatBpm, formatDuration, keyColor, TRACK_COLORS } from '$lib/format'
  import { heardKey, keyMatch, keyMatchColor, withinCutoff, type KeyMatch } from '$lib/mix/harmonic'
  import { chordLabel } from '$lib/keymap'
  import { TRACK_DRAG_TYPE } from '$lib/library.svelte'
  import { droppedPaths, isFileDrag } from '$lib/library/drop'
  import type { SortKey } from '$lib/library/sort'
  import { menuAt, tidy, type MenuRequest } from '$lib/menu'
  import { fileMenu, trackMenu, type TrackMenuShortcut } from '$lib/trackMenu'
  import type { ConvertPreset, Track } from '$lib/types'
  import type { HTMLAttributes } from 'svelte/elements'
  import type { CueSort } from '../../../../preload/autoCue'
  import BrowserTable from './browser/BrowserTable.svelte'
  import ConfirmDialog from './ConfirmDialog.svelte'
  import ContextMenu from './ContextMenu.svelte'
  import WaveformThumb from './WaveformThumb.svelte'
  import RatingStars from './RatingStars.svelte'
  import RowIcon from './RowIcon.svelte'

  let {
    onselect,
    onactivate,
    onedit,
    onautorelocate,
    onremove,
    onanalyse,
    onconvert
  }: {
    onselect: (track: Track) => void
    onactivate: (track: Track) => void
    onedit: (tracks: Track[]) => void
    onautorelocate: (tracks: Track[]) => void
    onremove: (tracks: Track[]) => void
    onanalyse: (tracks: Track[]) => void
    onconvert: (tracks: Track[], preset: ConvertPreset) => void
  } = $props()

  const { library, decks, keybinds, autoCue } = getApp()
  const playingByDeckTrack = $derived.by(() => {
    const tracks: Record<string, boolean> = {}
    for (const player of decks.shown) {
      const id = player.track?.id
      if (id) tracks[id] = tracks[id] || player.playing
    }
    return tracks
  })
  const masterHeardKey = $derived.by(() => {
    const master = decks.mixMaster
    return master?.track?.key && decks.mixPrefs.keyCutoff ? heardKey(master.track.key, master.tempo) : ''
  })
  function matchWithinCutoff(track: Track): KeyMatch | null {
    if (!masterHeardKey || track.missing || !track.key) return null
    const match = keyMatch(masterHeardKey, track.key)
    return withinCutoff(match, decks.mixPrefs.keyCutoff) ? match : null
  }
  const MATCH_LABELS: Record<KeyMatch, string> = {
    same: 'Same key as the master deck',
    relative: 'Relative key of the master deck',
    adjacent: 'One step from the master deck’s key',
    two: 'Two steps above the master deck’s key',
    boost: 'A semitone above the master deck’s key'
  }
  const isMac = window.api.platform === 'darwin'

  const stacked = $derived(library.browserTrackStyle === 'alternative')
  const duplicateView = $derived(library.sourceView?.type === 'duplicates')
  const numbered = $derived(library.positions.size > 0)
  const rowHeight = $derived(stacked ? stackedRowHeight(library.browserRowHeight) : library.browserRowHeight)
  const fontSize = $derived(rowFontSize(library.browserRowHeight))
  const columns = $derived(trackColumns({ stacked, groupedByDuplicate: duplicateView, numbered, rowHeight, fontSize }))
  const layout = new ColumnLayout({
    storageKey: BROWSER_COLUMNS_KEY,
    columns: COLUMNS,
    shownByDefault: SHOWN_BY_DEFAULT,
    currentColumns: () => columns
  })

  let table = $state<ReturnType<typeof BrowserTable<Track, SortKey>>>()
  const mountedTracks = $derived(table?.mountedRows() ?? [])
  const mountedCollectedIds = $derived(
    mountedTracks.filter((track) => track.collected !== false).map((track) => track.id)
  )

  export function ensureVisible(index: number): void {
    table?.ensureVisible(index)
  }

  export function scrollToTop(): void {
    table?.scrollToTop()
  }

  const list = $derived(library.visible)
  const emptyMessage = $derived.by(() => {
    if (library.status !== 'ready' || library.sourceLoading) return undefined
    return library.query ? `No tracks match “${library.query}”` : 'No tracks here'
  })
  const wantsPreview = $derived(!layout.isHidden('wave') || !layout.isHidden('cue'))
  const wantsCompat = $derived(!layout.isHidden('compat'))
  let compatTip = $state<{ id: string; top: number; left: number; above: boolean } | null>(null)
  const shownTip = $derived.by(() => {
    const tip = compatTip
    if (!tip || !mountedTracks.some((track) => track.id === tip.id)) return null
    return tip
  })

  function compatibilityOf(track: Track): Verdict {
    return verdictForTrack(track, library.probeOf(track), library.hardwareGreen)
  }

  function showCompat(node: HTMLElement, id: string): void {
    const rect = node.getBoundingClientRect()
    const above = rect.bottom + 150 > window.innerHeight
    compatTip = {
      id,
      top: above ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left - 8, window.innerWidth - 280)),
      above
    }
  }

  function hideCompat(id: string): void {
    if (compatTip?.id === id) compatTip = null
  }

  $effect(() => {
    if (!wantsPreview) return
    void browserPreviews.revision
    browserPreviews.request(mountedCollectedIds)
  })

  $effect(() => {
    if (!wantsCompat) return
    library.probeVisible(mountedCollectedIds)
  })

  const CUE_STARS = [
    { key: 'memory' as const, color: '#ff3b3b', label: 'Memory cue' },
    { key: 'hot' as const, color: '#2ee56b', label: 'Hot cue' },
    { key: 'phrase' as const, color: '#c084fc', label: 'Phrase analysis' }
  ]

  let pendingCollapse: string | null = null

  function rowMousedown(e: MouseEvent, track: Track): void {
    if (e.button !== 0) return
    pendingCollapse = null
    if (e.shiftKey) library.selectRange(track.id)
    else if (isMac ? e.metaKey : e.ctrlKey) library.toggleSelected(track.id)
    else if (library.selection.has(track.id) && library.selection.size > 1) pendingCollapse = track.id
    else onselect(track)
  }

  function rowMouseup(e: MouseEvent, track: Track): void {
    if (e.button === 0 && pendingCollapse === track.id) onselect(track)
    pendingCollapse = null
  }

  let rowMenu = $state<MenuRequest | null>(null)
  let deletingFiles = $state<Track[] | null>(null)
  let clearingCues = $state<{ tracks: Track[]; sorts: CueSort[] } | null>(null)

  async function clearCues(tracks: Track[], sorts: CueSort[]): Promise<void> {
    try {
      const cleared = await api.clearCues(
        tracks.map((track) => track.id),
        sorts
      )
      for (const { id, cues } of cleared) {
        browserPreviews.noteCues(id, cues)
        decks.refreshTrack(id)
      }
      if (cleared.length > 1) library.notify(`Cleared ${cueSortsName(sorts)} from ${cleared.length} tracks`)
    } catch (err) {
      library.notify(ipcErrorMessage(err), 'error')
    }
  }
  const trashName = window.api.platform === 'win32' ? 'Recycle Bin' : 'Trash'

  async function trashFiles(tracks: Track[]): Promise<void> {
    const paths = tracks.map((track) => track.path).filter(Boolean)
    const failed = await window.api.trash(paths)
    const gone = new Set(failed)
    library.dropFiles(paths.filter((path) => !gone.has(path)))
    if (failed.length) {
      const files = failed.length === 1 ? 'one file' : `${failed.length} files`
      library.notify(`Couldn’t move ${files} to the ${trashName}`, 'error')
    }
  }

  function shortcut(id: TrackMenuShortcut): string | undefined {
    const chord = keybinds.bindings[id][0]
    return chord ? chordLabel(chord) : undefined
  }

  function rowContextMenu(e: MouseEvent, track: Track): void {
    e.preventDefault()
    pendingCollapse = null
    if (!library.selection.has(track.id)) onselect(track)
    const selected = library.selectedTracks
    const loose = selected.filter((item) => item.collected === false)
    const owned = selected.filter((item) => item.collected !== false)
    if (owned.length) void library.loadPlaylistContents()
    const exportZip = (): void => void library.exportTracksZip(library.sourceTitle, selected)
    // Read lazily, so playlist membership icons appear once the contents load.
    rowMenu = menuAt(e, loose.length && !owned.length ? 'File' : 'Track', () =>
      tidy([
        ...(owned.length
          ? trackMenu(library, decks, owned, {
              edit: onedit,
              autoRelocate: onautorelocate,
              remove: onremove,
              analyse: onanalyse,
              autoCue: (tracks, sort) => void autoCue.run(tracks, sort),
              clearCues: (tracks, sorts) => (clearingCues = { tracks, sorts }),
              convert: onconvert,
              exportZip,
              shortcut
            })
          : []),
        owned.length && loose.length && { kind: 'separator' },
        ...(loose.length
          ? fileMenu(
              library,
              decks,
              loose,
              {
                importFiles: (paths, playlistId) => void library.importFiles(paths, playlistId),
                deleteFiles: (files) => (deletingFiles = files),
                exportZip: owned.length ? undefined : exportZip
              },
              owned.length === 0
            )
          : [])
      ])
    )
  }

  let ghost = $state<HTMLDivElement>()
  let ghostLabel = $state('')
  let dropIndex = $state<number | null>(null)
  const dragged = $derived(new Set(library.dragging ?? []))

  function dragStart(e: DragEvent, track: Track): void {
    if (library.source.type === 'device' || track.collected === false) {
      e.preventDefault()
      return
    }
    pendingCollapse = null
    if (!library.selection.has(track.id)) onselect(track)
    const ids = library.selectedTracks.filter((item) => item.collected !== false).map((item) => item.id)
    if (!ids.length) {
      e.preventDefault()
      return
    }
    library.dragging = ids
    library.dragAnchor = track.id
    void library.loadPlaylistContents()
    const transfer = e.dataTransfer
    if (!transfer) return
    transfer.effectAllowed = 'copyMove'
    transfer.setData(TRACK_DRAG_TYPE, JSON.stringify(ids))
    ghostLabel = ids.length === 1 ? track.title : `${ids.length} tracks`
    flushSync()
    if (ghost) transfer.setDragImage(ghost, -12, -8)
  }

  function dragEnd(): void {
    library.dragging = null
    library.dragAnchor = null
    dropIndex = null
  }

  function movesWithin(e: DragEvent): boolean {
    const into = e.relatedTarget
    return into instanceof Node && (e.currentTarget as HTMLElement).contains(into)
  }

  function reorderDragOver(e: DragEvent): void {
    if (!library.dragging || !library.canReorder) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    dropIndex = table?.dropIndexAt(e.clientY) ?? null
  }

  function reorderDragLeave(e: DragEvent): void {
    if (!movesWithin(e)) dropIndex = null
  }

  function reorderDrop(e: DragEvent): void {
    const ids = library.dragging
    const playlist = library.sourcePlaylist
    const index = dropIndex
    dropIndex = null
    if (!ids || !playlist || index === null || !library.canReorder) return
    e.preventDefault()
    void library.moveInPlaylist(playlist.id, ids, list[index]?.id ?? null)
  }

  let fileDrop = $state(false)
  const fileTarget = $derived(
    library.source.type === 'collection'
      ? 'collection'
      : library.sourcePlaylist?.kind === 'playlist'
        ? 'playlist'
        : null
  )

  function fileDragOver(e: DragEvent): void {
    if (library.dragging || !fileTarget || !isFileDrag(e)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    fileDrop = true
    if (fileTarget === 'playlist' && library.canReorder) dropIndex = table?.dropIndexAt(e.clientY) ?? null
  }

  function fileDragLeave(e: DragEvent): void {
    if (movesWithin(e)) return
    fileDrop = false
    if (!library.dragging) dropIndex = null
  }

  function fileDropped(e: DragEvent): void {
    if (!fileDrop) return
    e.preventDefault()
    fileDrop = false
    const index = dropIndex
    dropIndex = null
    const paths = droppedPaths(e)
    const playlist = library.sourcePlaylist
    if (fileTarget === 'playlist' && playlist) {
      const before = index === null ? undefined : (list[index]?.id ?? null)
      void library.importFiles(paths, playlist.id, before)
    } else {
      void library.importFiles(paths)
    }
  }

  function viewportDragOver(e: DragEvent): void {
    fileDragOver(e)
    if ((library.dragging || fileDrop) && library.canReorder) table?.scrollNearEdge(e.clientY)
  }

  function rowAttributes(track: Track): HTMLAttributes<HTMLDivElement> {
    const selected = library.selection.has(track.id)
    return {
      class: [
        selected ? 'bg-select' : 'hover:bg-surface',
        track.missing ? 'text-warn' : selected ? 'text-fg' : 'text-muted',
        library.canReorder && dragged.has(track.id) && 'opacity-40'
      ],
      'aria-selected': selected,
      title: track.missing ? 'Audio file not found. Right-click to relocate it.' : undefined,
      draggable: library.source.type !== 'device' && track.collected !== false,
      onmousedown: (e) => rowMousedown(e, track),
      onmouseup: (e) => rowMouseup(e, track),
      oncontextmenu: (e) => rowContextMenu(e, track),
      ondragstart: (e) => dragStart(e, track),
      ondragend: dragEnd,
      ondblclick: () => onactivate(track)
    }
  }
</script>

{#snippet cell(column: Column<SortKey>, track: Track, index: number)}
  {#if column.id === 'index'}
    {#if track.id in playingByDeckTrack}
      <RowIcon
        name="audio-lines"
        class={['ml-auto size-[1.12em] text-accent', playingByDeckTrack[track.id] && 'animate-pulse']}
      />
    {:else}
      {@const group = duplicateView ? library.positions.get(track.id) : undefined}
      <span class={track.missing ? 'text-warn/70' : 'text-faint'} title={group ? `Group ${group}` : undefined}>
        {library.positions.get(track.id) ?? index + 1}
      </span>
    {/if}
  {:else if column.id === 'color'}
    {#if TRACK_COLORS[track.color]}
      <span class="block h-[1.28em] w-[3px] rounded-full" style:background={TRACK_COLORS[track.color].hex}></span>
    {/if}
  {:else if column.id === 'art'}
    {@const fill = !stacked}
    {#if track.hasArtwork}
      <img
        src={artworkUrl(track.id, fill || rowHeight > 40 ? 'm' : 's')}
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        class={fill
          ? 'absolute inset-0 size-full object-cover object-top'
          : 'aspect-square h-full shrink-0 bg-raised object-cover'}
      />
    {:else}
      <span
        class={[
          'grid place-items-center bg-raised text-faint',
          fill ? 'absolute inset-0' : 'aspect-square h-full shrink-0'
        ]}
      >
        <RowIcon name="music" class="size-[1.12em]" />
      </span>
    {/if}
  {:else if column.id === 'title' && stacked}
    <span class="flex min-w-0 flex-col leading-[1.2]">
      <span class="flex min-w-0">
        <span class={['truncate font-medium', track.missing ? 'text-warn' : 'text-fg']}>{track.title}</span>
        {#if track.remixer}
          <span class={['ml-1.5 truncate', track.missing ? 'text-warn/70' : 'text-faint']}>{track.remixer}</span>
        {/if}
      </span>
      <span class={['truncate text-[0.88em]', track.missing ? 'text-warn/70' : 'text-muted']}>{track.artist}</span>
    </span>
  {:else if column.id === 'title'}
    <span class={['truncate font-medium', track.missing ? 'text-warn' : 'text-fg']}>{track.title}</span>
    {#if track.remixer}
      <span class={['ml-1.5 truncate', track.missing ? 'text-warn/70' : 'text-faint']}>{track.remixer}</span>
    {/if}
  {:else if column.id === 'bpm'}
    <span class={track.missing ? 'text-warn' : 'text-fg/90'}>{formatBpm(track.bpm)}</span>
  {:else if column.id === 'key'}
    {@const match = matchWithinCutoff(track)}
    {#if match}
      <span
        class="rounded px-[0.4em] py-[0.1em] font-semibold"
        style:background-color={keyMatchColor(match)}
        style:color="oklch(0.2 0.02 250)"
        title={`${MATCH_LABELS[match]} (${masterHeardKey})`}>{track.key}</span
      >
    {:else}
      <!-- While keys are highlighted, only the matches keep a colour so they stand out. -->
      <span class="font-medium" style:color={(!track.missing && !masterHeardKey && keyColor(track.key)) || 'inherit'}
        >{track.key}</span
      >
    {/if}
  {:else if column.id === 'duration'}
    {formatDuration(track.duration)}
  {:else if column.id === 'wave'}
    {@const row = browserPreviews.preview(track.id)}
    <WaveformThumb {track} wave={row?.wave ?? null} cues={row?.cues ?? []} />
  {:else if column.id === 'cue'}
    {#if track.collected === false}
      <span class="text-faint" title="Not in the collection" aria-label="Not in the collection">
        <RowIcon name="x" class="size-[1.12em]" />
      </span>
    {:else}
      {@const preview = browserPreviews.preview(track.id)}
      {@const labels = CUE_STARS.filter((star) => preview?.[star.key]).map((star) => star.label)}
      {#if labels.length}
        <!-- In a narrow column the stars shrink their boxes and overlap; the last one always shows whole. -->
        <span
          class="flex max-w-full min-w-0 items-center gap-0.5"
          aria-label={labels.join(', ')}
          title={labels.join(', ')}
        >
          {#each CUE_STARS as star (star.key)}
            {#if preview?.[star.key]}
              <span class="inline-flex min-w-[0.36em] shrink last:shrink-0" style:color={star.color} aria-hidden="true">
                <RowIcon name="star" class="size-[1.12em] shrink-0 fill-current" strokeWidth={0} />
              </span>
            {/if}
          {/each}
        </span>
      {/if}
    {/if}
  {:else if column.id === 'rating'}
    <RatingStars value={track.rating} starClass="size-[0.96em]" class="gap-px" />
  {:else if column.id === 'compat'}
    {@const verdict = compatibilityOf(track)}
    <span
      class="grid size-full place-items-center"
      role="img"
      aria-label={verdict.summary || verdict.problems[0] || 'Compatibility'}
      onmouseenter={(e) => showCompat(e.currentTarget, track.id)}
      onmouseleave={() => hideCompat(track.id)}
    >
      <span
        class={[
          'block size-[0.8em] rounded-full',
          verdict.color === 'green' && 'bg-ok',
          verdict.color === 'yellow' && 'bg-warn',
          verdict.color === 'red' && 'bg-danger'
        ]}
      ></span>
    </span>
  {:else if column.id === 'fileType'}
    <span
      class={[
        'rounded border px-1 py-px text-[0.8em] font-medium',
        track.missing ? 'border-warn/40 text-warn' : 'border-line text-faint'
      ]}
    >
      {track.fileType}
    </span>
  {:else}
    <span class="truncate">{track[column.id as keyof Track]}</span>
  {/if}
{/snippet}

<div class="relative h-full">
  <BrowserTable
    bind:this={table}
    {layout}
    rows={list}
    {rowHeight}
    {fontSize}
    {cell}
    {rowAttributes}
    {emptyMessage}
    sorting={{ current: library.sort, toggle: (key) => library.toggleSort(key) }}
    {dropIndex}
    viewportDrop={{ ondragover: viewportDragOver, ondragleave: fileDragLeave, ondrop: fileDropped }}
    rowsDrop={{ ondragover: reorderDragOver, ondragleave: reorderDragLeave, ondrop: reorderDrop }}
  />

  {#if fileDrop && dropIndex === null}
    <div
      class="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-accent-soft/40 ring-2 ring-accent/70 ring-inset"
    >
      <span class="rounded-md bg-raised px-3 py-1.5 text-[12.5px] font-medium text-fg shadow-lg">
        Import into {library.sourceTitle}
      </span>
    </div>
  {/if}

  {#if rowMenu}
    <ContextMenu menu={rowMenu} onclose={() => (rowMenu = null)} />
  {/if}

  {#if clearingCues}
    {@const { tracks, sorts } = clearingCues}
    {@const name = cueSortsName(sorts)}
    <ConfirmDialog
      title={`Clear ${name}`}
      message={`Delete all ${name} from ${tracks.length === 1 ? `“${tracks[0].title}”` : `${tracks.length} tracks`}? This can’t be undone.`}
      confirmLabel={`Clear ${name}`}
      danger
      onconfirm={() => void clearCues(tracks, sorts)}
      onclose={() => (clearingCues = null)}
    />
  {/if}

  {#if deletingFiles}
    {@const files = deletingFiles}
    <ConfirmDialog
      title={files.length === 1 ? 'Delete file' : 'Delete files'}
      message={files.length === 1
        ? `Move “${files[0].title}” to the ${trashName}? This file is not in the collection.`
        : `Move ${files.length} files to the ${trashName}? They are not in the collection.`}
      confirmLabel={`Move to ${trashName}`}
      danger
      onconfirm={() => void trashFiles(files)}
      onclose={() => (deletingFiles = null)}
    />
  {/if}

  <div
    bind:this={ghost}
    class="pointer-events-none fixed -top-20 left-0 max-w-64 truncate rounded-md border border-line bg-raised px-2.5 py-1 text-[12px] font-medium text-fg"
    aria-hidden="true"
  >
    {ghostLabel}
  </div>

  {#if shownTip}
    {@const tipped = library.byId.get(shownTip.id)}
    {#if tipped}
      {@const verdict = compatibilityOf(tipped)}
      <div
        class="pointer-events-none fixed z-50 w-72 rounded-md border border-line bg-surface px-2.5 py-2 text-[11.5px] leading-snug text-muted shadow-lg shadow-black/40"
        style:top="{shownTip.top}px"
        style:left="{shownTip.left}px"
        style:transform={shownTip.above ? 'translateY(-100%)' : undefined}
      >
        {#if verdict.summary}
          <p class="text-fg">{verdict.summary}</p>
        {/if}
        {#if verdict.problems.length}
          <ul class={['list-disc space-y-0.5 pl-4', verdict.summary && 'mt-1.5']}>
            {#each verdict.problems as problem (problem)}
              <li>{problem}</li>
            {/each}
          </ul>
        {/if}
        {#if verdict.incompatible.length}
          <p class={verdict.summary || verdict.problems.length ? 'mt-1.5' : ''}>
            <span class="text-fg">Incompatible:</span>
            {verdict.incompatible.join(', ')}
          </p>
        {/if}
      </div>
    {/if}
  {/if}
</div>
