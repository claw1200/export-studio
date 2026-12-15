import type {
  Backup,
  BackupSettings,
  Beatgrid,
  BeatgridSaved,
  Cue,
  CueMove,
  TrackCues,
  ConvertMode,
  ConvertPreset,
  ConvertResult,
  ImportResult,
  LibraryInfo,
  MissingScan,
  TrackInspection,
  RemoveResult,
  RestoreResult,
  Track,
  TrackDetail,
  TrackPreview,
  TrackEdit,
  TrackFileSync,
  TrackUpdate,
  DeviceLibraryView,
  TreeItem,
  PlaylistPolicy,
  UsbImportPreview,
  UsbImportResult,
  Volume,
  Phrase
} from './types'
import type { SectionStart } from '../../../preload/analysis'
import type { CueSort } from '../../../preload/autoCue'
import type { ArtistSeparator, DeviceSettings, SyncDecisions, SyncInspection } from '../../../preload/engine'

const call = window.api.call

export const api = {
  open: () => call<LibraryInfo>('library.open'),
  reload: () => call<LibraryInfo>('library.reload'),
  setWritable: (writable: boolean) => call<LibraryInfo>('library.setWritable', { writable }),
  info: () => call<LibraryInfo>('library.info'),
  tracks: () => call<Track[]>('library.tracks'),
  playlists: () => call<TreeItem[]>('library.playlists'),
  histories: () => call<TreeItem[]>('library.histories'),
  myTags: () => call<TreeItem[]>('library.myTags'),
  playlistMembers: () => call<string[]>('library.playlistMembers'),
  readFiles: (paths: string[], artistSeparator: ArtistSeparator) =>
    call<Partial<Track>[]>('files.read', { paths, artistSeparator }),
  playlistTracks: (id: string) => call<string[]>('playlist.tracks', { id }),
  historyTracks: (id: string) => call<string[]>('history.tracks', { id }),
  trackDetail: (id: string) => call<TrackDetail>('track.detail', { id }),
  trackCues: (ids: string[]) => call<TrackCues[]>('track.cues', { ids }),
  trackPreviews: (ids: string[]) => call<TrackPreview[]>('track.previews', { ids }),
  setHotCue: (id: string, kind: number, ms: number, endMs: number | null = null) =>
    call<Cue[]>('cue.setHot', { id, kind, ms, endMs }),
  addMemoryCue: (id: string, ms: number, endMs: number | null = null) =>
    call<Cue[]>('cue.addMemory', { id, ms, endMs }),
  deleteCue: (id: string, cueId: string) => call<Cue[]>('cue.delete', { id, cueId }),
  clearCues: (ids: string[], sorts: CueSort[]) =>
    call<TrackCues[]>('cue.clear', { ids, memory: sorts.includes('memory'), hot: sorts.includes('hot') }),
  setCueColor: (id: string, cueId: string, colorIndex: number | null) =>
    call<Cue[]>('cue.setColor', { id, cueId, colorIndex }),
  setPhrases: (id: string, phrases: SectionStart[]) => call<Phrase[]>('track.setPhrases', { id, phrases }),
  setBeatgrid: (id: string, grid: Beatgrid, cues: CueMove[]) =>
    call<BeatgridSaved>('beatgrid.set', { id, times: grid.times, beats: grid.beats, bpms: grid.bpms, cues }),
  updateTracks: (ids: string[], fields: TrackEdit, writeTags: boolean) =>
    call<TrackUpdate>('track.update', { ids, fields, writeTags }),
  relocate: (moves: Record<string, string>) => call<Track[]>('track.relocate', { moves }),
  findMissing: (ids: string[], directory: string) => call<MissingScan>('track.findMissing', { ids, directory }),
  inspectTracks: (tracks: { id: string; size?: number; mtime?: string | null }[]) =>
    call<TrackInspection[]>('track.inspect', { tracks }),
  updateFromFiles: (ids: string[], artistSeparator: ArtistSeparator) =>
    call<TrackFileSync>('track.updateFromFiles', { ids, artistSeparator }),
  writeToFiles: (ids: string[]) => call<TrackFileSync>('track.writeToFiles', { ids }),
  fileMetadata: (path: string, artistSeparator: ArtistSeparator) =>
    call<TrackEdit>('files.metadata', { path, artistSeparator }),
  importTracks: (paths: string[], playlistId: string | null, artwork: boolean, artistSeparator: ArtistSeparator) =>
    call<ImportResult>('track.import', { paths, playlistId, artwork, artistSeparator }),
  removeFromCollection: (ids: string[]) => call<RemoveResult>('track.removeFromCollection', { ids }),
  convertTracks: (ids: string[], preset: ConvertPreset, mode: ConvertMode) =>
    call<ConvertResult>('track.convert', { ids, preset, mode }),
  addToPlaylist: (id: string, trackIds: string[]) => call<string[]>('playlist.add', { id, trackIds }),
  removeFromPlaylist: (id: string, trackIds: string[]) => call<string[]>('playlist.remove', { id, trackIds }),
  moveInPlaylist: (id: string, trackIds: string[], index: number) =>
    call<string[]>('playlist.move', { id, trackIds, index }),
  movePlaylistTree: (id: string, parent: string, index: number) =>
    call<TreeItem[]>('playlist.treeMove', { id, parent, index }),
  createPlaylist: (name: string, parentId: string, folder: boolean, trackIds: string[]) =>
    call<{ id: string; playlists: TreeItem[] }>('playlist.create', { name, parentId, folder, trackIds }),
  renamePlaylist: (id: string, name: string) => call<TreeItem[]>('playlist.rename', { id, name }),
  deletePlaylist: (id: string) => call<TreeItem[]>('playlist.delete', { id }),
  addTag: (id: string, trackIds: string[]) => call<Track[]>('tag.add', { id, trackIds }),
  removeTag: (id: string, trackIds: string[]) => call<Track[]>('tag.remove', { id, trackIds }),
  usbList: () => call<Volume[]>('usb.list'),
  usbSettings: (volumeId: string) => call<DeviceSettings>('usb.settings', { volumeId }),
  usbSetSettings: (volumeId: string, settings: DeviceSettings) =>
    call<DeviceSettings>('usb.setSettings', { volumeId, settings }),
  usbEject: (volumeId: string) => call<void>('usb.eject', { volumeId }),
  usbPlaylists: (volumeId: string) => call<TreeItem[]>('usb.playlists', { volumeId }),
  usbHistories: (volumeId: string) => call<TreeItem[]>('usb.histories', { volumeId }),
  usbLibraries: (volumeId: string) => call<DeviceLibraryView[]>('usb.libraries', { volumeId }),
  usbSelection: (volumeId: string) => call<{ playlistIds: string[] }>('usb.selection', { volumeId }),
  usbTracks: (volumeId: string, playlistId: string | null) => call<Track[]>('usb.tracks', { volumeId, playlistId }),
  usbHistoryTracks: (volumeId: string, historyId: string) =>
    call<Track[]>('usb.historyTracks', { volumeId, historyId }),
  usbSyncReview: (volumeId: string, playlistIds: string[], convert?: ConvertPreset) =>
    call<SyncInspection>('usb.syncReview', { volumeId, playlistIds, convert }),
  usbSync: (volumeId: string, playlistIds: string[], review?: SyncDecisions, convert?: ConvertPreset) =>
    call<{ volumeId: string; tracks: number; playlists: number }>('usb.sync', {
      volumeId,
      playlistIds,
      review,
      convert
    }),
  usbSyncCancel: () => call<void>('usb.syncCancel'),
  usbRecoveryStatus: (volumeId: string) => call<{ required: boolean }>('usb.recoveryStatus', { volumeId }),
  usbRecover: (volumeId: string) => call<{ recovered: boolean }>('usb.recover', { volumeId }),
  usbImportPreview: (volumeId: string, folder: string | null, policy: PlaylistPolicy = 'skipExisting') =>
    call<UsbImportPreview>('usb.importPreview', {
      volumeId,
      folder,
      ...(policy === 'skipExisting' ? {} : { policy })
    }),
  usbImport: (volumeId: string, folder: string | null, policy: PlaylistPolicy, artistSeparator: ArtistSeparator) =>
    call<UsbImportResult>('usb.import', {
      volumeId,
      folder,
      artistSeparator,
      ...(policy === 'skipExisting' ? {} : { policy })
    }),
  usbFormat: (volumeId: string) => call<void>('usb.format', { volumeId }),
  backupList: () => call<Backup[]>('backup.list'),
  backupCreate: () => call<Backup>('backup.create'),
  backupRestore: (id: string) => call<RestoreResult>('backup.restore', { id }),
  backupDelete: (id: string) => call<Backup[]>('backup.delete', { id }),
  backupSettings: () => call<BackupSettings>('backup.settings'),
  setBackupSettings: (settings: Partial<BackupSettings>) => call<BackupSettings>('backup.setSettings', settings),
  onEvent: window.api.onEvent,
  showItemInFolder: window.api.showItemInFolder,
  choosePath: window.api.choosePath
}

function mediaUrl(kind: 'art', id: string, query = ''): string {
  return `media://${kind}/${encodeURIComponent(id)}${query}`
}

export const artworkUrl = (id: string, size: 's' | 'm' | '' = 'm'): string =>
  mediaUrl('art', id, size ? `?size=${size}` : '')
