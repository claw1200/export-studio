import { api } from './api'
import {
  clampRowHeight,
  parseRowHeight,
  ROW_HEIGHT_DEFAULT,
  ROW_HEIGHT_MAX,
  ROW_HEIGHT_MIN,
  ROW_HEIGHT_STEP
} from './browserColumns'
import { browserPreviews } from './browserPreview.svelte'
import { CuePalette } from './cuePalette.svelte'
import { clearDetailCache } from './deck/session.svelte'
import { clearWaveCache } from './deck/waves.svelte'
import { cueStats, newestFirst, type SortKey, sortTracks, type TrackSort } from './library/sort'
import { buildTree, type TreeNode } from './library/tree'
import { duplicateGroups, rankCopies } from './library/duplicates'
import { verdictForTrack } from './hardware/compatibility'
import { DEFAULT_GREEN, playerById, PLAYERS } from './hardware/players'
import { isRekordboxPresetTrack } from './library/factory'
import { loadViews, looseTrack, matchesTrack, pathKey, saveViews, type FileEntry } from './library/views'
import { Listeners } from './listeners'
import { syncPhaseLabel, syncStoppable } from './syncProgress'
import { defineSetting, flag, oneOf } from './settings'
import type {
  ConvertMode,
  ConvertPreset,
  Cue,
  FileFailure,
  ImportResult,
  LibraryInfo,
  PluginSource,
  Source,
  SyncProgress,
  AudioProbe,
  Track,
  TrackEdit,
  TrackFileSync,
  TrackViewFilters,
  TreeItem,
  PlaylistPolicy,
  UsbImportResult,
  View,
  Volume
} from './types'
import { DEVICE_TRACKS_READ_ONLY, isDeviceTrack, isLooseFile } from './trackIds'
import type { ArtistSeparator, SyncDecisions } from '../../../preload/engine'
import type { ZipProgress, ZipResult, ZipSource } from '../../../shared/zip'

export interface SyncOptions {
  review?: SyncDecisions
  /** Tracks not already in its format go onto the USB converted. */
  convert?: ConvertPreset
  ejectAfter: boolean
}

export const TRACK_DRAG_TYPE = 'application/x-exportstudio-tracks'

/** Tracks dragged in from outside the library, which a drop on the collection or a playlist adds. */
export type IncomingTracks = { addTo: (playlistId: string | null) => void }
export const PLAYLIST_TREE_DRAG_TYPE = 'application/x-exportstudio-playlist-tree'

/**
 * How track rows are drawn in the browser. Standard is one line with artwork filling the column width.
 * Alternative shows the whole cover and stacks the artist under the title, in place of the Artist column.
 */
export type BrowserTrackStyle = 'standard' | 'alternative'

export const DEFAULT_LIBRARY_PREFS = {
  writeFileTags: false,
  artistSeparator: 'semicolon' as ArtistSeparator,
  importArtwork: true,
  hideStreaming: true,
  hidePresetTracks: true,
  doubleClickToLoad: true,
  browserTrackStyle: 'standard' as BrowserTrackStyle,
  browserRowHeight: ROW_HEIGHT_DEFAULT,
  hardwareGreen: DEFAULT_GREEN
}

export const IMPORT_ARTWORK = defineSetting('library.importArtwork', {
  tab: 'database',
  label: 'Import artwork',
  description: 'Copy embedded cover art into rekordbox.',
  parse: flag,
  default: DEFAULT_LIBRARY_PREFS.importArtwork,
  formerKeys: ['analysis.importArtwork', 'importArtwork']
})
export const WRITE_FILE_TAGS = defineSetting('library.writeFileTags', {
  tab: 'database',
  label: 'Write track info to file tags',
  description: 'Also save edited text fields to the audio files’ tags. Rating and colour stay in rekordbox.',
  parse: flag,
  default: DEFAULT_LIBRARY_PREFS.writeFileTags,
  formerKeys: ['writeFileTags']
})
export const ARTIST_SEPARATOR = defineSetting<ArtistSeparator>('library.artistSeparator', {
  tab: 'database',
  label: 'Separate artists with',
  description: 'Used by Import and Update metadata. Rekordbox uses a space.',
  parse: oneOf(['space', 'semicolon']),
  default: DEFAULT_LIBRARY_PREFS.artistSeparator
})
export const DOUBLE_CLICK_TO_LOAD = defineSetting('browser.doubleClickToLoad', {
  tab: 'general',
  label: 'Double-click to load',
  description: 'Single-click selects, double-click loads and plays.',
  parse: flag,
  default: DEFAULT_LIBRARY_PREFS.doubleClickToLoad,
  formerKeys: ['doubleClickToLoad']
})
export const BROWSER_TRACK_STYLE = defineSetting<BrowserTrackStyle>('browser.trackStyle', {
  tab: 'display',
  label: 'Track style',
  description: 'Standard fits more tracks. Alternative stacks title and artist beside full artwork.',
  parse: oneOf(['standard', 'alternative']),
  default: DEFAULT_LIBRARY_PREFS.browserTrackStyle,
  formerKeys: [
    'browserTrackStyle',
    { key: 'browserArtwork', parse: (raw) => (raw === 'whole' ? 'alternative' : undefined) }
  ]
})
export const BROWSER_ROW_HEIGHT = defineSetting('browser.rowHeight', {
  tab: 'display',
  label: 'Track height',
  description: 'Row height in the browser. Text and artwork scale with it.',
  format: `Pixels, from ${ROW_HEIGHT_MIN} to ${ROW_HEIGHT_MAX} in steps of ${ROW_HEIGHT_STEP}.`,
  parse: parseRowHeight,
  default: DEFAULT_LIBRARY_PREFS.browserRowHeight,
  formerKeys: ['browserRowHeight']
})
export const COMPATIBILITY_TARGET = defineSetting('browser.compatibilityTarget', {
  tab: 'display',
  label: 'Target player',
  description: 'Green plays here and on newer players. Yellow plays here only. Red will not play here.',
  format: `A player id: ${PLAYERS.map((player) => JSON.stringify(player.id)).join(', ')}.`,
  parse: (raw) => (typeof raw === 'string' && playerById(raw) ? raw : undefined),
  default: DEFAULT_LIBRARY_PREFS.hardwareGreen,
  formerKeys: ['hardwareGreen']
})
export const HIDE_STREAMING = defineSetting('browser.hideStreaming', {
  tab: 'display',
  label: 'Hide streaming tracks',
  description: 'Hide tracks from streaming services. They stay in rekordbox.',
  parse: flag,
  default: DEFAULT_LIBRARY_PREFS.hideStreaming,
  formerKeys: ['hideStreaming']
})
export const HIDE_PRESET_TRACKS = defineSetting('browser.hidePresetTracks', {
  tab: 'display',
  label: 'Hide preset tracks',
  description: 'Hide the sampler presets rekordbox installs. They stay in rekordbox.',
  parse: flag,
  default: DEFAULT_LIBRARY_PREFS.hidePresetTracks,
  formerKeys: ['hidePresetTracks']
})

interface ProbeRecord {
  size: number
  mtime: string | null
  missing: boolean
  unreadable: boolean
  audio: AudioProbe | null
}

function dropCaches(): void {
  clearDetailCache()
  clearWaveCache()
  browserPreviews.forget()
}

const READ_ONLY = 'Unlock editing to change the library'
const NOTICE_MS = 6000

function profileStage(name: string, started: number): void {
  if (import.meta.env.DEV) {
    console.info(`[library-profile] renderer ${name} ${(performance.now() - started).toFixed(1)}ms`)
  }
}

export type NoticeLevel = 'info' | 'warning' | 'error'

function zipSummary({ path, written, skipped }: ZipResult): string {
  const file = path.split(/[\\/]/).pop()
  const exported = `Exported ${written === 1 ? 'one file' : `${written.toLocaleString()} files`} to ${file}`
  return skipped ? `${exported}. ${skipped.toLocaleString()} missing file(s) were left out` : exported
}

export class Library {
  tracks = $state.raw<Track[]>([])
  playlists = $state.raw<TreeItem[]>([])
  histories = $state.raw<TreeItem[]>([])
  myTags = $state.raw<TreeItem[]>([])
  info = $state.raw<LibraryInfo | null>(null)
  devices = $state.raw<Volume[]>([])
  devicePlaylists = $state.raw<Record<string, TreeItem[]>>({})
  deviceHistories = $state.raw<Record<string, TreeItem[]>>({})
  deviceTracks = $state.raw<Track[]>([])
  views = $state.raw<View[]>(loadViews())
  readonly cuePalette = new CuePalette()
  playlistMembers = $state.raw<ReadonlySet<string>>(new Set())
  /** Track ids of each normal playlist, filled on demand by `loadPlaylistContents`. */
  playlistContents = $state.raw<ReadonlyMap<string, ReadonlySet<string>>>(new Map())
  private contentsLoading: Promise<void> | null = null
  private contentsGeneration = 0
  /** Files under the open file view, in directory order. */
  fileEntries = $state.raw<FileEntry[]>([])
  /** The device being synced, imported from or formatted. */
  syncVolumeId = $state<string | null>(null)
  syncing = $derived(this.syncVolumeId !== null)
  syncProgress = $state<SyncProgress | null>(null)
  syncError = $state<string | null>(null)
  syncingPlaylists = $state(false)
  syncStopping = $state(false)
  canStopSync = $derived(this.syncingPlaylists && !this.syncStopping && syncStoppable(this.syncProgress))
  syncLabel = $derived(
    this.syncStopping && syncStoppable(this.syncProgress) ? 'Stopping sync' : syncPhaseLabel(this.syncProgress)
  )

  status = $state<'idle' | 'loading' | 'ready' | 'error'>('idle')
  error = $state<string | null>(null)
  changed = $state(false)
  switching = $state(false)
  lockError = $state<string | null>(null)
  lockLevel = $state<NoticeLevel>('error')

  writable = $derived(this.info?.writable ?? false)

  source = $state.raw<Source>({ type: 'collection' })
  sourceIds = $state.raw<string[] | null>(null)
  sourceLoading = $state(false)
  query = $state('')
  sort = $state.raw<TrackSort | null>(null)
  selectedId = $state<string | null>(null)
  selection = $state.raw<ReadonlySet<string>>(new Set())
  private anchorId: string | null = null

  editError = $state<string | null>(null)
  editLevel = $state<NoticeLevel>('info')
  importing = $state(false)
  exportingZip = $state(false)
  zipProgress = $state.raw<ZipProgress | null>(null)
  converting = $state(false)
  convertProgress = $state.raw<{ done: number; total: number } | null>(null)
  renamingId = $state<string | null>(null)
  dragging = $state.raw<string[] | null>(null)
  incoming = $state.raw<IncomingTracks | null>(null)
  /** The row a drag of `dragging` was started on: what a deck loads when they are dropped on it. */
  dragAnchor: string | null = null
  private noticeTimer: ReturnType<typeof setTimeout> | undefined
  private tracksUpdated = new Listeners<[tracks: Track[]]>()
  private imported = new Listeners<[tracks: Track[]]>()
  private removed = new Listeners<[ids: string[]]>()

  viewById = $derived(new Map(this.views.map((view) => [view.id, view])))
  sourceView = $derived(this.source.type === 'view' ? (this.viewById.get(this.source.id) ?? null) : null)
  /** Bumped when a header probe lands, so visible compatibility lights can update. */
  probeRevision = $state(0)
  /** Session cache of header probes, keyed by path. Size and mtime decide when to read again. */
  private probeCache = new Map<string, ProbeRecord>()
  private probeInflight = new Set<string>()
  private probeQueue: string[] = []
  private probeTimer: ReturnType<typeof setTimeout> | undefined

  /** Open duplicates view, keeper first inside each group. */
  private listedDuplicates = $derived.by(() => {
    const view = this.sourceView
    if (view?.type !== 'duplicates') return null
    const groups = new Map<string, number>()
    const tracks: Track[] = []
    duplicateGroups(this.tracks, view.rules).forEach((group, index) => {
      for (const track of rankCopies(group, this.playlistMembers)) {
        groups.set(track.id, index + 1)
        tracks.push(track)
      }
    })
    return { tracks, groups }
  })
  private looseTracks = $derived(this.fileEntries.flatMap((entry) => (entry.loose ? [entry.loose] : [])))
  byId = $derived(new Map([...this.tracks, ...this.deviceTracks, ...this.looseTracks].map((t) => [t.id, t])))
  private byPath = $derived(new Map(this.tracks.filter((t) => t.path).map((t) => [pathKey(t.path), t])))
  playlistById = $derived(new Map(this.playlists.map((p) => [p.id, p])))
  playlistTree = $derived(buildTree(this.playlists))
  historyTree = $derived(buildTree(this.histories))
  tagTree = $derived(buildTree(this.myTags))
  tagNames = $derived(new Map(this.myTags.map((t) => [t.id, t.name])))
  missingTracks = $derived(this.tracks.filter((t) => t.missing))
  tagCounts = $derived.by(() => {
    const counts = new Map<string, number>()
    for (const t of this.tracks) {
      if (!this.shown(t)) continue
      for (const id of t.myTags) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  })
  /** Collection rows after the display filters. */
  collectionSize = $derived(this.tracks.filter((track) => this.shown(track)).length)

  private haystack = $derived(
    new Map(
      [...this.tracks, ...this.deviceTracks, ...this.looseTracks].map((t) => [
        t.id,
        [t.title, t.artist, t.album, t.genre, t.label, t.remixer, t.comment, t.key, t.originalArtist]
          .join('\u0001')
          .toLowerCase()
      ])
    )
  )

  /** Playlist position, history position, or duplicate group number. All are 1-based. */
  positions = $derived.by(() => {
    const grouped = this.listedDuplicates
    if (grouped) return grouped.groups
    const out = new Map<string, number>()
    if (this.source.type === 'device' && (this.source.playlistId || this.source.historyId)) {
      this.deviceTracks.forEach((track, i) => {
        if (!out.has(track.id)) out.set(track.id, i + 1)
      })
      return out
    }
    if (this.source.type !== 'playlist' && this.source.type !== 'history') return out
    this.sourceIds?.forEach((id, i) => {
      if (!out.has(id)) out.set(id, i + 1)
    })
    return out
  })

  private allSourceTracks = $derived.by(() => {
    const src = this.source
    if (src.type === 'collection') return this.tracks
    if (src.type === 'device') return this.deviceTracks
    if (src.type === 'tag') return this.tracks.filter((t) => t.myTags.includes(src.id))
    if (src.type === 'view') return this.viewTracks(src.id)
    if (src.type === 'cuePalette') return this.tracksOf(this.cuePalette.ids)
    return this.sourceIds ? this.tracksOf(this.sourceIds) : []
  })

  /** The collection's tracks with these ids, in their order, leaving out any it doesn't hold. */
  tracksOf(ids: readonly string[]): Track[] {
    const out: Track[] = []
    for (const id of ids) {
      const track = this.byId.get(id)
      if (track) out.push(track)
    }
    return out
  }

  listsTracks = $derived(this.source.type !== 'plugin')
  sourceTracks = $derived(this.allSourceTracks.filter((track) => this.shown(track)))

  visible = $derived.by(() => {
    let list = this.sourceTracks
    const terms = this.query.toLowerCase().split(/\s+/).filter(Boolean)
    if (terms.length) {
      list = list.filter((t) => {
        const h = this.haystack.get(t.id) ?? ''
        return terms.every((term) => h.includes(term))
      })
    }
    if (this.sort) {
      const ranks = this.sort.key === 'compat' ? this.compatRanks(list) : undefined
      return sortTracks(list, this.sort, this.positions, ranks)
    }
    const tracksView = this.source.type === 'view' && this.viewById.get(this.source.id)?.type === 'tracks'
    if (this.source.type === 'collection' || this.source.type === 'tag' || tracksView) return newestFirst(list)
    return list
  })

  selected = $derived(this.selectedId ? (this.byId.get(this.selectedId) ?? null) : null)
  selectedTracks = $derived.by(() => {
    const picked = this.visible.filter((t) => this.selection.has(t.id))
    return picked.length || !this.selected ? picked : [this.selected]
  })

  sourcePlaylist = $derived(this.source.type === 'playlist' ? this.playlistById.get(this.source.id) : undefined)
  canReorder = $derived(
    this.writable &&
      this.sourcePlaylist?.kind === 'playlist' &&
      (!this.sort || (this.sort.key === 'position' && this.sort.dir === 1)) &&
      !this.query.trim()
  )

  sourceTitle = $derived.by(() => {
    const src = this.source
    if (src.type === 'collection') return 'Collection'
    if (src.type === 'cuePalette') return 'Cue Palette'
    if (src.type === 'device') {
      const volume = this.devices.find((item) => item.id === src.volumeId)
      if (src.historyId) {
        return (
          this.deviceHistories[src.volumeId]?.find((item) => item.id === src.historyId)?.name ??
          volume?.name ??
          'Device'
        )
      }
      if (!src.playlistId) return volume?.name ?? 'Device'
      return (
        this.devicePlaylists[src.volumeId]?.find((item) => item.id === src.playlistId)?.name ?? volume?.name ?? 'Device'
      )
    }
    if (src.type === 'view') return this.viewById.get(src.id)?.name ?? 'View'
    if (src.type === 'plugin') return this.pluginItemTitle(src)
    const list = src.type === 'playlist' ? this.playlists : src.type === 'history' ? this.histories : this.myTags
    return list.find((i) => i.id === src.id)?.name ?? ''
  })

  private sourceToken = 0

  constructor(private readonly pluginItemTitle: (source: PluginSource) => string) {
    api.onEvent((event, data) => {
      if (event === 'library.changed') this.changed = true
      if (event === 'usb.volumes') void this.refreshDevices()
      if (event === 'usb.progress') this.syncProgress = data as SyncProgress
      if (event === 'convert.progress') {
        if (this.converting) this.convertProgress = data as { done: number; total: number }
      }
      if (event === 'library.rekordbox') {
        const running = Boolean((data as { running?: boolean } | undefined)?.running)
        if (this.info && this.info.rekordboxRunning !== running) {
          this.info = { ...this.info, rekordboxRunning: running }
        }
        if (!running) this.lockError = null
      }
      if (event === 'library.locked') {
        dropCaches()
        this.info = data as LibraryInfo
        this.changed = false
        this.lockError = null
        void this.refreshContents()
      }
    })
  }

  collectedAt(path: string): Track | undefined {
    return this.byPath.get(pathKey(path))
  }

  async load(reload = false): Promise<void> {
    const totalStarted = performance.now()
    this.status = 'loading'
    this.error = null
    if (reload) dropCaches()
    try {
      let stageStarted = performance.now()
      this.info = reload ? await api.reload() : await api.open()
      profileStage(reload ? 'library.reload' : 'library.open', stageStarted)
      stageStarted = performance.now()
      await this.refreshContents()
      profileStage('library.refreshContents', stageStarted)
      stageStarted = performance.now()
      await this.refreshDevices()
      profileStage('library.refreshDevices', stageStarted)
      this.status = 'ready'
      profileStage('library.load.total', totalStarted)
    } catch (e) {
      this.error = (e as Error).message
      this.status = 'error'
      profileStage('library.load.failed', totalStarted)
    }
  }

  async setWritable(on: boolean): Promise<boolean> {
    if (this.switching || on === this.writable) return false
    if (on && this.info?.rekordboxRunning) {
      this.lockError = 'Close rekordbox before editing the library'
      this.lockLevel = 'warning'
      return false
    }
    this.switching = true
    this.lockError = null
    try {
      this.info = await api.setWritable(on)
      dropCaches()
      await this.refreshContents()
      return this.writable === on
    } catch (e) {
      this.lockError = (e as Error).message
      this.lockLevel = 'error'
      try {
        const info = await api.info()
        const reopened = info.writable !== this.writable || info.snapshotTime !== this.info?.snapshotTime
        this.info = info
        if (reopened) {
          dropCaches()
          await this.refreshContents()
        }
      } catch {
        return false
      }
      return false
    } finally {
      this.switching = false
    }
  }

  setTrackBpm(id: string, bpm: number): void {
    if (this.byId.get(id)?.bpm === bpm) return
    this.tracks = this.tracks.map((t) => (t.id === id ? { ...t, bpm } : t))
  }

  selectOnly(id: string): void {
    this.selectedId = id
    this.selection = new Set([id])
    this.anchorId = id
  }

  toggleSelected(id: string): void {
    const next = new Set(this.selection)
    if (next.has(id) && next.size > 1) {
      next.delete(id)
      if (this.selectedId === id) this.selectedId = [...next].at(-1) ?? null
    } else {
      next.add(id)
      this.selectedId = id
    }
    this.selection = next
    this.anchorId = id
  }

  selectRange(id: string): void {
    const list = this.visible
    const from = list.findIndex((t) => t.id === (this.anchorId ?? this.selectedId))
    const to = list.findIndex((t) => t.id === id)
    if (from < 0 || to < 0) return this.selectOnly(id)
    const [lo, hi] = from < to ? [from, to] : [to, from]
    this.selection = new Set(list.slice(lo, hi + 1).map((t) => t.id))
    this.selectedId = id
  }

  selectAll(): void {
    const list = this.visible
    if (!list.length) return
    this.selection = new Set(list.map((t) => t.id))
    if (!this.selectedId || !this.selection.has(this.selectedId)) this.selectedId = list[0].id
  }

  get writeFileTags(): boolean {
    return WRITE_FILE_TAGS.value
  }

  get artistSeparator(): ArtistSeparator {
    return ARTIST_SEPARATOR.value
  }

  get importArtwork(): boolean {
    return IMPORT_ARTWORK.value
  }

  get hideStreaming(): boolean {
    return HIDE_STREAMING.value
  }

  get hidePresetTracks(): boolean {
    return HIDE_PRESET_TRACKS.value
  }

  get doubleClickToLoad(): boolean {
    return DOUBLE_CLICK_TO_LOAD.value
  }

  get browserTrackStyle(): BrowserTrackStyle {
    return BROWSER_TRACK_STYLE.value
  }

  get browserRowHeight(): number {
    return BROWSER_ROW_HEIGHT.value
  }

  get hardwareGreen(): string {
    return COMPATIBILITY_TARGET.value
  }

  setWriteFileTags(on: boolean): void {
    WRITE_FILE_TAGS.set(on)
  }

  setArtistSeparator(separator: ArtistSeparator): void {
    ARTIST_SEPARATOR.set(separator)
  }

  setImportArtwork(on: boolean): void {
    IMPORT_ARTWORK.set(on)
  }

  setHideStreaming(on: boolean): void {
    HIDE_STREAMING.set(on)
  }

  setHidePresetTracks(on: boolean): void {
    HIDE_PRESET_TRACKS.set(on)
  }

  setDoubleClickToLoad(on: boolean): void {
    DOUBLE_CLICK_TO_LOAD.set(on)
  }

  /** A row the browser lists. File-list rows that are not in the collection always stay. */
  private shown(track: Track): boolean {
    if (track.collected === false) return true
    if (this.hideStreaming && track.streaming) return false
    if (this.hidePresetTracks && isRekordboxPresetTrack(track.path)) return false
    return true
  }

  setBrowserTrackStyle(style: BrowserTrackStyle): void {
    BROWSER_TRACK_STYLE.set(style)
  }

  setBrowserRowHeight(height: number): void {
    BROWSER_ROW_HEIGHT.set(clampRowHeight(height))
  }

  setHardwareGreen(id: string): void {
    if (!playerById(id)) return
    COMPATIBILITY_TARGET.set(id)
  }

  /** Red, then yellow, then green. Reads the probe cache so a finished header check can re-sort. */
  private compatRanks(list: readonly Track[]): Map<string, number> {
    const greenId = this.hardwareGreen
    const ranks = new Map<string, number>()
    for (const track of list) {
      const verdict = verdictForTrack(track, this.probeOf(track), greenId)
      ranks.set(track.id, verdict.color === 'red' ? 0 : verdict.color === 'yellow' ? 1 : 2)
    }
    return ranks
  }

  /** Header probe for a track, once a visible row has been read. */
  probeOf(track: Track): ProbeRecord | undefined {
    void this.probeRevision
    if (!track.path) return undefined
    return this.probeCache.get(pathKey(track.path))
  }

  /** Queue header probes for the rows on screen. Collection files only. */
  probeVisible(ids: readonly string[]): void {
    const known = new Set(this.tracks.map((track) => track.id))
    const next: string[] = []
    for (const id of ids) {
      if (!known.has(id) || this.probeInflight.has(id)) continue
      const track = this.byId.get(id)
      if (!track?.path || track.streaming) continue
      if (this.probeCache.has(pathKey(track.path))) continue
      next.push(id)
    }
    this.probeQueue = next
    clearTimeout(this.probeTimer)
    if (!next.length) return
    this.probeTimer = setTimeout(() => void this.flushProbes(), 40)
  }

  onTracksUpdated(listener: (tracks: Track[]) => void): () => void {
    return this.tracksUpdated.add(listener)
  }

  onImported(listener: (tracks: Track[]) => void): () => void {
    return this.imported.add(listener)
  }

  onRemoved(listener: (ids: string[]) => void): () => void {
    return this.removed.add(listener)
  }

  /** Apply rows from outside an edit, such as finished analysis. */
  updateRows(rows: Track[]): void {
    this.applyTracks(rows)
  }

  /** Refresh the CUE and waveform sort keys after cues are saved. */
  noteCueCounts(id: string, cues: Cue[]): void {
    const track = this.byId.get(id)
    if (!track) return
    const stats = cueStats(cues, track.phrase)
    if (stats.cueStars === track.cueStars && stats.cueCount === track.cueCount) return
    const fresh = { ...track, ...stats }
    this.replaceTrack(id, fresh)
  }

  notify(message: string, level: NoticeLevel = 'info'): void {
    clearTimeout(this.noticeTimer)
    this.editError = message
    this.editLevel = level
    this.noticeTimer = setTimeout(() => {
      if (this.editError === message) this.editError = null
    }, NOTICE_MS)
  }

  private async edit<T>(run: () => Promise<T>): Promise<T | undefined> {
    if (!this.writable) {
      this.notify(READ_ONLY)
      return undefined
    }
    clearTimeout(this.noticeTimer)
    this.editError = null
    try {
      return await run()
    } catch (e) {
      this.notify((e as Error).message, 'error')
      return undefined
    }
  }

  private replaceTrack(id: string, fresh: Track): void {
    if (isDeviceTrack(id)) this.deviceTracks = this.deviceTracks.map((row) => (row.id === id ? fresh : row))
    else this.applyTracks([fresh])
  }

  private applyTracks(rows: Track[]): void {
    if (!rows.length) return
    const fresh = new Map(rows.map((r) => [r.id, r]))
    this.tracks = this.tracks.map((t) => fresh.get(t.id) ?? t)
    this.tracksUpdated.notify(rows)
    if (!this.sourceLoading) void this.fillFileGaps()
  }

  setMissing(id: string, missing: boolean): void {
    const track = this.byId.get(id)
    if (!track || track.missing === missing) return
    const fresh = { ...track, missing }
    this.replaceTrack(id, fresh)
  }

  private applyPlaylistIds(id: string, ids: string[]): void {
    this.playlists = this.playlists.map((p) => (p.id === id ? { ...p, count: ids.length } : p))
    this.playlistContents = new Map(this.playlistContents).set(id, new Set(ids))
    if (this.source.type === 'playlist' && this.source.id === id) this.sourceIds = ids
  }

  private applyPlaylists(playlists: TreeItem[]): void {
    this.playlists = playlists
    const src = this.source
    if (src.type === 'playlist' && !playlists.some((p) => p.id === src.id)) void this.setSource({ type: 'collection' })
  }

  async updateTracks(ids: string[], fields: TrackEdit, writeTags = this.writeFileTags): Promise<boolean> {
    if (!ids.length || !Object.keys(fields).length) return true
    if (ids.some(isLooseFile)) {
      this.notify('Import a file before editing it')
      return false
    }
    if (ids.some(isDeviceTrack)) {
      this.notify('Device tracks follow the playlist synced to that volume')
      return false
    }
    const result = await this.edit(() => api.updateTracks(ids, fields, writeTags))
    if (!result) return false
    this.applyTracks(result.tracks)
    const failed = result.tagErrors
    if (failed.length) {
      const files = failed.length === 1 ? 'one file' : `${failed.length} files`
      this.notify(`Saved to rekordbox, but couldn’t write tags to ${files}: ${failed[0]}`, 'warning')
    }
    return true
  }

  async updateFromFiles(tracks: Track[]): Promise<void> {
    const ids = tracks.map((track) => track.id)
    const result = await this.edit(() => api.updateFromFiles(ids, this.artistSeparator))
    if (!result) return
    this.applyTracks(result.tracks)
    this.notify(this.tagUpdateSummary(result), result.failed.length ? 'warning' : 'info')
  }

  /** Resolves to what went wrong, or null. */
  async writeToFiles(tracks: Track[]): Promise<string | null> {
    const result = await this.edit(() => api.writeToFiles(tracks.map((track) => track.id)))
    if (!result) return this.editError
    this.applyTracks(result.tracks)
    return result.failed.length ? this.failureSummary(result.failed, 'written') : null
  }

  fileMetadata(track: Track): Promise<TrackEdit> {
    return api.fileMetadata(track.path, this.artistSeparator)
  }

  private tagUpdateSummary({ tracks, failed }: TrackFileSync): string {
    const parts: string[] = []
    if (tracks.length) parts.push(`Updated ${tracks.length === 1 ? 'one track' : `${tracks.length} tracks`}.`)
    else if (!failed.length) parts.push('Already up to date.')
    if (failed.length) parts.push(this.failureSummary(failed, 'read'))
    return parts.join(' ')
  }

  async relocate(moves: Record<string, string>): Promise<boolean> {
    if (!Object.keys(moves).length) return true
    const result = await this.edit(() => api.relocate(moves))
    if (!result) return false
    dropCaches()
    this.applyTracks(result)
    return true
  }

  async locate(track: Track): Promise<void> {
    if (!this.writable) return this.notify(READ_ONLY)
    const folder = track.path.replace(/[\\/][^\\/]*$/, '')
    const path = await api.choosePath('audio', folder || undefined)
    if (path) await this.relocate({ [track.id]: path })
  }

  /** Ask for files or a folder and import them, into the open playlist when there is one. */
  async chooseImport(kind: 'files' | 'folder'): Promise<void> {
    if (!this.writable) return this.notify('Unlock editing to import tracks')
    const paths = await window.api.chooseImport(kind)
    const playlist = this.sourcePlaylist?.kind === 'playlist' ? this.sourcePlaylist.id : null
    await this.importFiles(paths, playlist)
  }

  /**
   * Import files and folders into the collection. With a playlist they are added to it too, at the
   * end or just before `beforeId` when that is given.
   */
  async importFiles(
    paths: string[],
    playlistId: string | null = null,
    beforeId?: string | null
  ): Promise<ImportResult | null> {
    if (!paths.length) return null
    if (!this.writable) {
      this.notify('Unlock editing to import tracks')
      return null
    }
    if (this.importing) {
      this.notify('Wait for the current import to finish')
      return null
    }
    this.importing = true
    try {
      const files = await window.api.expandPaths(paths)
      if (!files.length) {
        this.notify('No audio files that rekordbox can import')
        return null
      }
      const result = await this.edit(() =>
        api.importTracks(files, playlistId, this.importArtwork, this.artistSeparator)
      )
      if (!result) return null
      const known = new Set(this.tracks.map((t) => t.id))
      const fresh = result.tracks.filter((t) => !known.has(t.id))
      if (fresh.length) this.tracks = [...this.tracks, ...fresh]
      this.applyTracks(result.tracks.filter((t) => known.has(t.id)))
      this.adoptFileImports(result.ids)
      if (playlistId && result.playlist) {
        this.applyPlaylistIds(playlistId, result.playlist)
        if (beforeId !== undefined && result.ids.length) await this.moveInPlaylist(playlistId, result.ids, beforeId)
        await this.refreshMembers()
      }
      void this.fillFileGaps()
      this.notify(this.importSummary(result, playlistId), result.failed.length ? 'warning' : 'info')
      if (result.tracks.length) this.imported.notify(result.tracks)
      return result
    } finally {
      this.importing = false
    }
  }

  private importSummary(result: ImportResult, playlistId: string | null): string {
    const count = (n: number): string => (n === 1 ? 'one track' : `${n} tracks`)
    const into = playlistId ? ` into ${this.playlistById.get(playlistId)?.name ?? 'the playlist'}` : ''
    const parts: string[] = []
    if (result.tracks.length) parts.push(`Imported ${count(result.tracks.length)}${into}.`)
    else if (playlistId && result.skipped) parts.push(`Added ${count(result.skipped)}${into}.`)
    if (result.skipped) {
      parts.push(
        result.skipped === 1
          ? 'One was already in the collection.'
          : `${result.skipped} were already in the collection.`
      )
    }
    if (result.failed.length) parts.push(this.failureSummary(result.failed, 'imported'))
    return parts.join(' ') || 'Nothing to import'
  }

  private failureSummary(failed: FileFailure[], action: string): string {
    const [first] = failed
    const name = first.path.split(/[\\/]/).pop()
    const files = failed.length === 1 ? 'One file' : `${failed.length} files`
    return `${files} couldn’t be ${action} (${name}: ${first.error}).`
  }

  exportTracksZip(name: string, tracks: Track[]): Promise<void> {
    return this.exportZip(name, () => this.zipSources(tracks, []))
  }

  /** A folder's playlists each become a folder in the archive. */
  exportPlaylistZip(node: TreeNode): Promise<void> {
    return this.exportZip(node.name || 'Untitled', () => this.playlistZipSources(node, []))
  }

  exportViewZip(view: View): Promise<void> {
    return this.exportZip(view.name, () => this.viewZipSources(view))
  }

  private async exportZip(name: string, collect: () => ZipSource[] | Promise<ZipSource[]>): Promise<void> {
    if (this.exportingZip) return
    this.exportingZip = true
    const unsubscribe = window.api.onZipProgress((progress) => (this.zipProgress = progress))
    try {
      const sources = await collect()
      if (!sources.length) {
        this.notify('No files to export')
        return
      }
      const result = await window.api.exportZip(name, sources)
      if (result) this.notify(zipSummary(result), result.skipped ? 'warning' : 'info')
    } catch (e) {
      this.notify((e as Error).message, 'error')
    } finally {
      unsubscribe()
      this.exportingZip = false
      this.zipProgress = null
    }
  }

  private zipSources(tracks: Track[], folders: string[]): ZipSource[] {
    return tracks
      .filter((track) => track.path && !track.streaming && this.shown(track))
      .map((track) => ({ path: track.path, folders }))
  }

  private async playlistZipSources(node: TreeNode, folders: string[]): Promise<ZipSource[]> {
    if (node.kind !== 'folder') {
      const ids = await api.playlistTracks(node.id)
      return this.zipSources(
        ids.flatMap((id) => this.byId.get(id) ?? []),
        folders
      )
    }
    const children = await Promise.all(
      node.children.map((child) => this.playlistZipSources(child, [...folders, child.name || 'Untitled']))
    )
    return children.flat()
  }

  private async viewZipSources(view: View): Promise<ZipSource[]> {
    if (view.type === 'tracks') return this.zipSources(this.tracksMatching(view.filters), [])
    if (view.type === 'duplicates') {
      return this.zipSources(duplicateGroups(this.tracks, view.rules).flat(), [])
    }
    const paths = await window.api.expandPaths([view.directory])
    return paths
      .filter((path) => view.showInCollection || !this.collectedAt(path))
      .map((path) => ({ path, folders: [] }))
  }

  /** Remove tracks from the collection and every playlist, deleting cues and the beatgrid. */
  async removeFromCollection(ids: string[], trash = false): Promise<boolean> {
    const local = ids.filter((id) => !isDeviceTrack(id))
    if (!local.length) {
      this.notify('Device tracks follow the playlist synced to that volume')
      return false
    }
    const paths = local
      .map((id) => this.byId.get(id))
      .filter((t): t is Track => !!t && !t.missing && !t.streaming && !!t.path)
      .map((t) => t.path)
    const result = await this.edit(() => api.removeFromCollection(local))
    if (!result) return false
    const gone = new Set(result.removed)
    this.tracks = this.tracks.filter((t) => !gone.has(t.id))
    this.playlists = result.playlists
    this.forgetPlaylistContents()
    if (this.sourceIds) this.sourceIds = this.sourceIds.filter((id) => !gone.has(id))
    this.selection = new Set([...this.selection].filter((id) => !gone.has(id)))
    if (this.selectedId && gone.has(this.selectedId)) this.selectedId = null
    this.removed.notify(result.removed)
    await this.refreshMembers()
    void this.fillFileGaps()
    const count = gone.size === 1 ? 'one track' : `${gone.size} tracks`
    if (trash && paths.length) {
      const failed = await window.api.trash(paths)
      if (failed.length) {
        const files = failed.length === 1 ? 'one file' : `${failed.length} files`
        this.notify(`Removed ${count}, but couldn’t move ${files} to the Trash`, 'warning')
        return true
      }
    }
    this.notify(`Removed ${count} from the collection`)
    return true
  }

  /** Encode tracks to `preset` and point the library at the new files, or add them as copies. */
  async convertTracks(ids: string[], preset: ConvertPreset, mode: ConvertMode): Promise<boolean> {
    const local = ids.filter((id) => !isDeviceTrack(id) && !isLooseFile(id))
    if (!local.length || this.converting) return false
    this.converting = true
    try {
      const result = await this.edit(() => api.convertTracks(local, preset, mode))
      if (!result) return false
      dropCaches()
      const known = new Set(this.tracks.map((t) => t.id))
      const fresh = result.tracks.filter((t) => !known.has(t.id))
      if (fresh.length) this.tracks = [...this.tracks, ...fresh]
      this.applyTracks(result.tracks.filter((t) => known.has(t.id)))
      const count = result.ids.length === 1 ? 'one track' : `${result.ids.length} tracks`
      let message = `Converted ${count}`
      if (result.originals.length) {
        const failed = await window.api.trash(result.originals)
        if (failed.length) message += `, but couldn\u2019t move ${failed.length} original file(s) to the Trash`
      }
      if (result.failed.length) {
        const first = result.failed[0]
        const title = this.byId.get(first.id)?.title ?? 'a track'
        message += `. ${result.failed.length} failed (${title}: ${first.error})`
      }
      const problems = result.failed.length > 0 || message.includes('Trash')
      this.notify(
        result.ids.length || result.failed.length ? message : 'Nothing to convert',
        result.failed.length && !result.ids.length ? 'error' : problems ? 'warning' : 'info'
      )
      return result.failed.length === 0
    } finally {
      this.converting = false
      this.convertProgress = null
    }
  }

  async addToPlaylist(playlistId: string, ids: string[]): Promise<void> {
    if (ids.some(isLooseFile)) {
      this.notify('Import a file before adding it to a playlist')
      return
    }
    if (ids.some(isDeviceTrack)) {
      this.notify('Device tracks stay on the volume')
      return
    }
    const before = this.playlistById.get(playlistId)?.count ?? 0
    const result = await this.edit(() => api.addToPlaylist(playlistId, ids))
    if (!result) return
    this.applyPlaylistIds(playlistId, result)
    await this.refreshMembers()
    const name = this.playlistById.get(playlistId)?.name ?? 'the playlist'
    if (result.length === before) this.notify(`Already in ${name}`)
  }

  async removeFromPlaylist(playlistId: string, ids: string[]): Promise<void> {
    if (ids.some(isDeviceTrack)) {
      this.notify(DEVICE_TRACKS_READ_ONLY)
      return
    }
    const result = await this.edit(() => api.removeFromPlaylist(playlistId, ids))
    if (result) {
      this.applyPlaylistIds(playlistId, result)
      await this.refreshMembers()
    }
  }

  /** Move tracks so they sit just before `beforeId`, or at the end when it is null. */
  async moveInPlaylist(playlistId: string, ids: string[], beforeId: string | null): Promise<void> {
    if (ids.some(isDeviceTrack)) {
      this.notify(DEVICE_TRACKS_READ_ONLY)
      return
    }
    if (!(this.source.type === 'playlist' && this.source.id === playlistId && this.sourceIds)) return
    const current = this.sourceIds
    const found = beforeId === null ? -1 : current.indexOf(beforeId)
    const index = found < 0 ? current.length : found
    const moving = new Set(ids)
    const before = current.slice(0, index).filter((id) => !moving.has(id)).length
    const rest = current.filter((id) => !moving.has(id))
    this.sourceIds = [...rest.slice(0, before), ...current.filter((id) => moving.has(id)), ...rest.slice(before)]
    const result = await this.edit(() => api.moveInPlaylist(playlistId, ids, index))
    if (result) this.applyPlaylistIds(playlistId, result)
    else await this.setSource(this.source)
  }

  async createPlaylist(parentId = 'root', folder = false, trackIds: string[] = []): Promise<string | null> {
    if (trackIds.some(isDeviceTrack)) {
      this.notify(DEVICE_TRACKS_READ_ONLY)
      return null
    }
    const name = folder ? 'New folder' : 'New playlist'
    const result = await this.edit(() => api.createPlaylist(name, parentId, folder, trackIds))
    if (!result) return null
    this.playlists = result.playlists
    if (!folder) this.playlistContents = new Map(this.playlistContents).set(result.id, new Set(trackIds))
    this.renamingId = result.id
    if (trackIds.length) await this.refreshMembers()
    return result.id
  }

  async movePlaylistTree(id: string, parent: string, index: number): Promise<boolean> {
    const result = await this.edit(() => api.movePlaylistTree(id, parent, index))
    if (!result) return false
    this.applyPlaylists(result)
    return true
  }

  async renamePlaylist(id: string, name: string): Promise<void> {
    this.renamingId = null
    const current = this.playlistById.get(id)
    if (!current || !name.trim() || name.trim() === current.name) return
    this.playlists = this.playlists.map((p) => (p.id === id ? { ...p, name: name.trim() } : p))
    const result = await this.edit(() => api.renamePlaylist(id, name))
    this.applyPlaylists(result ?? this.playlists.map((p) => (p.id === id ? current : p)))
  }

  async deletePlaylist(id: string): Promise<void> {
    const result = await this.edit(() => api.deletePlaylist(id))
    if (result) {
      this.applyPlaylists(result)
      await this.refreshMembers()
    }
  }

  async setTag(tagId: string, ids: string[], on: boolean): Promise<void> {
    if (ids.some(isDeviceTrack)) {
      this.notify(DEVICE_TRACKS_READ_ONLY)
      return
    }
    const result = await this.edit(() => (on ? api.addTag(tagId, ids) : api.removeTag(tagId, ids)))
    if (result) this.applyTracks(result)
  }

  private async refreshContents(): Promise<void> {
    const started = performance.now()
    const [tracks, playlists, histories, myTags, members] = await Promise.all([
      api.tracks(),
      api.playlists(),
      api.histories(),
      api.myTags(),
      api.playlistMembers()
    ])
    this.tracks = tracks
    this.playlists = playlists
    this.histories = histories
    this.myTags = myTags
    this.playlistMembers = new Set(members)
    this.forgetPlaylistContents()
    this.changed = false
    await this.setSource(this.source)
    profileStage('library.contentHydration', started)
  }

  async ejectDevice(volumeId: string): Promise<void> {
    await api.usbEject(volumeId)
    await this.refreshDevices()
  }

  async refreshDevices(): Promise<void> {
    try {
      const volumes = await api.usbList()
      const present = new Set(volumes.map((volume) => volume.id))
      this.devices = volumes
      for (const id of Object.keys(this.devicePlaylists)) {
        if (!present.has(id)) this.forgetDeviceLists(id)
      }
      if (this.source.type === 'device' && !present.has(this.source.volumeId)) {
        await this.setSource({ type: 'collection' })
      }
    } catch (e) {
      this.notify((e as Error).message, 'error')
    }
  }

  /** Loads a device's playlists and histories, once until the device changes. */
  async devicePlaylistTree(volumeId: string): Promise<TreeItem[]> {
    if (!this.devicePlaylists[volumeId]) {
      const [rows, histories] = await Promise.all([api.usbPlaylists(volumeId), api.usbHistories(volumeId)])
      this.devicePlaylists = { ...this.devicePlaylists, [volumeId]: rows }
      this.deviceHistories = { ...this.deviceHistories, [volumeId]: histories }
    }
    return this.devicePlaylists[volumeId]
  }

  private forgetDeviceLists(volumeId: string): void {
    const playlists = { ...this.devicePlaylists }
    const histories = { ...this.deviceHistories }
    delete playlists[volumeId]
    delete histories[volumeId]
    this.devicePlaylists = playlists
    this.deviceHistories = histories
  }

  private async runDeviceJob<T>(volumeId: string, phase: string, run: () => Promise<T>): Promise<T | null> {
    if (this.syncing) return null
    this.syncVolumeId = volumeId
    this.syncError = null
    this.syncProgress = { phase }
    try {
      return await run()
    } catch (e) {
      this.syncError = (e as Error).message
      return null
    } finally {
      this.syncVolumeId = null
    }
  }

  private async reloadDevice(volumeId: string): Promise<void> {
    const refreshPlaylists = volumeId in this.devicePlaylists
    this.forgetDeviceLists(volumeId)
    await this.refreshDevices()
    if (refreshPlaylists) await this.devicePlaylistTree(volumeId)
    if (this.source.type === 'device' && this.source.volumeId === volumeId) await this.setSource(this.source)
  }

  /** Resolves to a summary, or null with `syncError` set. Either way the outcome also shows as a notice. */
  async syncTo(
    volumeId: string,
    playlistIds: string[],
    { review, convert, ejectAfter }: SyncOptions
  ): Promise<string | null> {
    if (this.syncing) return null
    if (!playlistIds.length) {
      this.syncError = 'Select a playlist to sync'
      return null
    }
    this.syncingPlaylists = true
    const summary = await this.runDeviceJob(volumeId, 'reading', async () => {
      await api.usbSync(volumeId, playlistIds, review, convert)
      await this.reloadDevice(volumeId)
      const ejectable = this.devices.some((device) => device.id === volumeId && device.ejectable)
      if (!ejectAfter || !ejectable) return 'Sync finished'
      this.syncProgress = { phase: 'eject' }
      await this.ejectDevice(volumeId)
      return 'Sync finished and the device was ejected'
    })
    const stopped = this.syncStopping
    this.syncingPlaylists = this.syncStopping = false
    if (summary) this.notify(summary)
    else if (stopped) {
      this.syncError = null
      this.notify('Sync stopped. The USB was left as it was')
    } else if (this.syncError) this.notify(this.syncError, 'error')
    return summary
  }

  async stopSync(): Promise<void> {
    if (!this.canStopSync) return
    this.syncStopping = true
    await api.usbSyncCancel()
  }

  async importDevice(
    volumeId: string,
    folder: string | null = null,
    policy: PlaylistPolicy = 'skipExisting'
  ): Promise<UsbImportResult | null> {
    if (this.syncing) return null
    if (!this.writable) {
      this.syncError = 'Unlock editing to import tracks'
      this.notify(this.syncError)
      return null
    }
    return this.runDeviceJob(volumeId, 'import', async () => {
      const result = await api.usbImport(volumeId, folder, policy, this.artistSeparator)
      await this.refreshContents()
      return result
    })
  }

  async formatDevice(volumeId: string): Promise<boolean> {
    const formatted = await this.runDeviceJob(volumeId, 'format', async () => {
      await api.usbFormat(volumeId)
      this.forgetDeviceLists(volumeId)
      await this.refreshDevices()
      if (this.source.type === 'device' && this.source.volumeId === volumeId)
        await this.setSource({ type: 'collection' })
      return true
    })
    return formatted ?? false
  }

  saveView(view: View): void {
    const next = this.views.some((item) => item.id === view.id)
      ? this.views.map((item) => (item.id === view.id ? view : item))
      : [...this.views, view]
    this.views = next
    saveViews(next)
    if (this.isSource({ type: 'view', id: view.id })) void this.setSource({ type: 'view', id: view.id })
  }

  deleteView(id: string): void {
    this.views = this.views.filter((view) => view.id !== id)
    saveViews(this.views)
    if (this.isSource({ type: 'view', id })) void this.setSource({ type: 'collection' })
  }

  /** Drop files that were moved to the Trash from the open file view. */
  dropFiles(paths: string[]): void {
    const gone = new Set(paths.map((path) => pathKey(path)))
    const ids = new Set(
      this.fileEntries.flatMap((entry) => (gone.has(pathKey(entry.path)) && entry.loose ? [entry.loose.id] : []))
    )
    this.fileEntries = this.fileEntries.filter((entry) => !gone.has(pathKey(entry.path)))
    if (!ids.size) return
    this.selection = new Set([...this.selection].filter((id) => !ids.has(id)))
    if (this.selectedId && ids.has(this.selectedId)) this.selectedId = null
  }

  private clearSelection(): void {
    this.selectedId = null
    this.selection = new Set()
    this.anchorId = null
  }

  private resetForNewSource(): void {
    this.query = ''
    this.sort = null
    this.selection = this.selectedId ? new Set([this.selectedId]) : new Set()
  }

  async setSource(source: Source): Promise<void> {
    const token = ++this.sourceToken
    if (!this.isSource(source)) this.resetForNewSource()
    this.source = source
    if (source.type === 'plugin') this.clearSelection()
    if (
      source.type === 'collection' ||
      source.type === 'tag' ||
      source.type === 'cuePalette' ||
      source.type === 'plugin'
    ) {
      this.sourceIds = null
      this.deviceTracks = []
      this.fileEntries = []
      this.sourceLoading = false
      return
    }
    if (source.type === 'view') {
      this.sourceIds = null
      this.deviceTracks = []
      const view = this.viewById.get(source.id)
      if (!view || view.type !== 'files') {
        this.fileEntries = []
        this.sourceLoading = false
        return
      }
      await this.loadFileView(view.directory, view.showInCollection, token)
      return
    }
    if (source.type === 'device') {
      this.sourceIds = null
      this.fileEntries = []
      this.sourceLoading = true
      try {
        const rows = source.historyId
          ? await api.usbHistoryTracks(source.volumeId, source.historyId)
          : await api.usbTracks(source.volumeId, source.playlistId)
        if (token === this.sourceToken) this.deviceTracks = rows
      } catch (e) {
        if (token === this.sourceToken) {
          this.deviceTracks = []
          this.notify((e as Error).message, 'error')
        }
      } finally {
        if (token === this.sourceToken) this.sourceLoading = false
      }
      return
    }
    this.deviceTracks = []
    this.fileEntries = []
    this.sourceLoading = true
    try {
      const ids = source.type === 'playlist' ? await api.playlistTracks(source.id) : await api.historyTracks(source.id)
      if (token === this.sourceToken) this.sourceIds = ids
    } finally {
      if (token === this.sourceToken) this.sourceLoading = false
    }
  }

  toggleSort(key: SortKey): void {
    const cur = this.sort
    if (!cur || cur.key !== key) this.sort = { key, dir: 1 }
    else if (cur.dir === 1) this.sort = { key, dir: -1 }
    else this.sort = null
  }

  private tracksMatching(filters: TrackViewFilters): Track[] {
    return this.tracks.filter((track) => matchesTrack(track, filters, this.playlistMembers.has(track.id)))
  }

  private viewTracks(id: string): Track[] {
    const view = this.viewById.get(id)
    if (!view) return []
    if (view.type === 'tracks') return this.tracksMatching(view.filters)
    if (view.type === 'duplicates') return this.listedDuplicates?.tracks ?? []
    const out: Track[] = []
    for (const entry of this.fileEntries) {
      const match = this.collectedAt(entry.path)
      if (match) {
        if (view.showInCollection) out.push(match)
      } else if (entry.loose) out.push(entry.loose)
    }
    return out
  }

  /** Fetch the tracks of every normal playlist not cached yet, so menus and drops can show membership. */
  loadPlaylistContents(): Promise<void> {
    if (this.contentsLoading) return this.contentsLoading
    const missing = this.playlists.filter((p) => p.kind === 'playlist' && !this.playlistContents.has(p.id))
    if (!missing.length) return Promise.resolve()
    const generation = this.contentsGeneration
    const load = async (): Promise<void> => {
      const rows = await Promise.all(
        missing.map((p) =>
          api.playlistTracks(p.id).then(
            (ids) => [p.id, new Set(ids)] as const,
            () => null
          )
        )
      )
      if (generation !== this.contentsGeneration) return
      const next = new Map(this.playlistContents)
      // Entries written by an edit while this was loading are newer, so they stay.
      for (const row of rows) if (row && !next.has(row[0])) next.set(row[0], row[1])
      this.playlistContents = next
    }
    const loading = load().finally(() => {
      if (this.contentsLoading === loading) this.contentsLoading = null
    })
    this.contentsLoading = loading
    return loading
  }

  private forgetPlaylistContents(): void {
    this.contentsGeneration++
    this.contentsLoading = null
    this.playlistContents = new Map()
  }

  private async refreshMembers(): Promise<void> {
    try {
      this.playlistMembers = new Set(await api.playlistMembers())
    } catch {
      // The previous set stays. The next library refresh replaces it.
    }
  }

  /** Point a file-view selection at the collection row once that file has been imported. */
  private adoptFileImports(ids: string[]): void {
    if (!this.fileEntries.length || !ids.length) return
    const imported = new Map<string, string>()
    for (const id of ids) {
      const track = this.byId.get(id)
      if (track?.path) imported.set(pathKey(track.path), id)
    }
    const remap = new Map<string, string>()
    for (const entry of this.fileEntries) {
      const id = imported.get(pathKey(entry.path))
      if (id && entry.loose) remap.set(entry.loose.id, id)
    }
    if (!remap.size) return
    if (this.selectedId && remap.has(this.selectedId)) this.selectedId = remap.get(this.selectedId) ?? this.selectedId
    this.selection = new Set([...this.selection].map((id) => remap.get(id) ?? id))
  }

  private async flushProbes(): Promise<void> {
    const ids = this.probeQueue.splice(0, 40)
    const tracks = ids.flatMap((id) => {
      const track = this.byId.get(id)
      return track?.path ? [track] : []
    })
    if (!tracks.length) return
    for (const track of tracks) this.probeInflight.add(track.id)
    try {
      const rows = await api.inspectTracks(
        tracks.map((track) => {
          const cached = this.probeCache.get(pathKey(track.path))
          return cached ? { id: track.id, size: cached.size, mtime: cached.mtime } : { id: track.id }
        })
      )
      for (const row of rows) {
        const track = this.byId.get(row.id)
        const key = track?.path ? pathKey(track.path) : ''
        if (!key || row.same) continue
        this.probeCache.set(key, {
          size: row.size,
          mtime: row.mtime,
          missing: row.issues.some((issue) => issue.code === 'missing'),
          unreadable: row.issues.some((issue) => issue.code === 'unreadable'),
          audio: row.audio
        })
      }
      this.probeRevision += 1
    } catch (error) {
      this.notify((error as Error).message, 'error')
    } finally {
      for (const track of tracks) this.probeInflight.delete(track.id)
    }
    if (this.probeQueue.length) void this.flushProbes()
  }

  private async loadFileView(directory: string, showInCollection: boolean, token: number): Promise<void> {
    this.sourceLoading = true
    this.fileEntries = []
    try {
      const files = await window.api.expandPaths([directory])
      if (token !== this.sourceToken) return
      const entries: FileEntry[] = []
      const pending: string[] = []
      for (const path of files) {
        if (this.collectedAt(path)) {
          if (showInCollection) entries.push({ path, loose: null })
        } else {
          entries.push({ path, loose: null })
          pending.push(path)
        }
      }
      if (token !== this.sourceToken) return
      this.fileEntries = entries
      await this.readLoosePaths(pending, token)
    } catch (e) {
      if (token === this.sourceToken) {
        this.fileEntries = []
        this.notify((e as Error).message, 'error')
      }
    } finally {
      if (token === this.sourceToken) this.sourceLoading = false
    }
  }

  private async readLoosePaths(paths: string[], token: number): Promise<void> {
    const batch = 40
    for (let index = 0; index < paths.length; index += batch) {
      if (token !== this.sourceToken) return
      const chunk = paths.slice(index, index + batch)
      let rows: Track[]
      try {
        rows = (await api.readFiles(chunk, this.artistSeparator)).map((row, i) => looseTrack(chunk[i], row))
      } catch (e) {
        this.notify((e as Error).message, 'error')
        rows = chunk.map((path) => looseTrack(path))
      }
      if (token !== this.sourceToken) return
      const byPath = new Map(rows.map((row) => [pathKey(row.path), row]))
      this.fileEntries = this.fileEntries.map((entry) => {
        const loose = byPath.get(pathKey(entry.path))
        return loose ? { ...entry, loose } : entry
      })
    }
  }

  /** Read tags for file-view paths that have left the collection. */
  private async fillFileGaps(): Promise<void> {
    if (this.source.type !== 'view') return
    const view = this.viewById.get(this.source.id)
    if (view?.type !== 'files') return
    const token = this.sourceToken
    const missing = this.fileEntries
      .filter((entry) => !entry.loose && !this.collectedAt(entry.path))
      .map((entry) => entry.path)
    if (missing.length) await this.readLoosePaths(missing, token)
  }

  isSource(source: Source): boolean {
    const cur = this.source
    if (cur.type !== source.type) return false
    if (cur.type === 'collection' || cur.type === 'cuePalette') return true
    if (cur.type === 'device' && source.type === 'device') {
      return (
        cur.volumeId === source.volumeId &&
        cur.playlistId === source.playlistId &&
        (cur.historyId ?? null) === (source.historyId ?? null)
      )
    }
    if (cur.type === 'plugin' && source.type === 'plugin') {
      return cur.pluginId === source.pluginId && cur.itemId === source.itemId
    }
    return 'id' in source && 'id' in cur && cur.id === source.id
  }
}
