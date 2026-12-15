export type PlaylistPolicy = 'skipExisting' | 'merge' | 'createNew'
export interface DeviceMenuSlot {
  id: number
  menuItem: number
  name: string
  sequence: number
  visible: boolean
}

export interface DeviceSettings {
  snapshot: string
  hasDisplaySettings: boolean
  display: {
    overview: 'half' | 'full'
    color: 'blue' | 'rgb' | '3band'
    keyDisplay: 'classic' | 'alphanumeric'
    position: 'center' | 'left'
  }
  library: {
    deviceName: string
    backgroundColor: number
    categories: DeviceMenuSlot[]
    sorts: DeviceMenuSlot[]
    subColumn: number | null
    colors: { id: number; name: string }[]
  } | null
  deviceLibraryBackground: number | null
  hasDeviceLibrary: boolean
  hasOneLibrary: boolean
}

export type ConvertMode = 'copy' | 'update' | 'update_delete'

export type SyncResolution = 'use_library' | 'restore_from_library' | 'discard_device_edits'
export type SyncSeverity = 'information' | 'decision_required' | 'blocked'

export interface SyncDiagnostic {
  id: string
  kind: string
  severity: SyncSeverity
  entity: string
  entityId: string
  name: string
  formats: string[]
  fields: string[]
  evidence: { field: string; baseline: string | null; device: string | null; library: string | null }[]
  detail: string
  allowedResolutions: SyncResolution[]
}

export interface SyncPlan {
  tracks: number
  playlists: number
  estimatedPeakBytes: number | null
  approximate: boolean
  /** Selected tracks copied as they are, converted, or left as the stick has them. */
  copy: number
  convert: number
  keep: number
  /** Tracks the sync takes off the stick. */
  remove: number
  /** The stick already holds exactly what the sync would write. */
  upToDate: boolean
}

export interface SyncInspection {
  token: string
  diagnostics: SyncDiagnostic[]
  plan: SyncPlan | null
}

export interface SyncConversion {
  format: string
  sampleRate?: number
  bitDepth?: number
  bitrate?: number
}

export interface SyncDecisions {
  token: string
  resolutions: Record<string, SyncResolution>
}

export interface TrackEditFields {
  title?: string
  comment?: string
  year?: number
  trackNo?: number
  rating?: number
  color?: number
  artist?: string
  remixer?: string
  originalArtist?: string
  composer?: string
  album?: string
  genre?: string
  label?: string
}

/** How several artists in a file become rekordbox's one artist text. */
export type ArtistSeparator = 'space' | 'semicolon'

export interface EngineCommandParams {
  'library.open': { dbPath?: string } | undefined
  'library.reload': undefined
  'library.setWritable': { writable: boolean }
  'library.info': undefined
  'library.tracks': undefined
  'library.playlists': undefined
  'library.histories': undefined
  'library.myTags': undefined
  'library.playlistMembers': undefined
  'playlist.tracks': { id: string }
  'history.tracks': { id: string }
  'track.detail': { id: string }
  'track.cues': { ids: string[] }
  'media.resolve': { kind: string; id: string; size?: string }
  'track.previews': { ids: string[] }
  'files.metadata': { path: string; artistSeparator: ArtistSeparator }
  'files.read': { paths: string[]; artistSeparator: ArtistSeparator }
  'track.findMissing': { ids: string[]; directory: string }
  'track.inspect': { tracks: { id: string; size?: number | string; mtime?: string | null }[] }
  'usb.list': undefined
  'usb.settings': { volumeId: string }
  'usb.setSettings': { volumeId: string; settings: DeviceSettings }
  'usb.playlists': { volumeId: string }
  'usb.histories': { volumeId: string }
  'usb.libraries': { volumeId: string }
  'usb.selection': { volumeId: string }
  'usb.tracks': { volumeId: string; playlistId?: string | null }
  'usb.historyTracks': { volumeId: string; historyId: string }
  'usb.detail': { id: string }
  'usb.media': { id: string }
  'usb.importPreview': { volumeId: string; folder?: string | null; policy?: PlaylistPolicy }
  'backup.list': undefined
  'backup.settings': undefined
  'backup.create': undefined
  'backup.delete': { id: string }
  'backup.restore': { id: string }
  'backup.setSettings': { auto?: boolean; keep?: number; interval?: number }
  'track.removeFromCollection': { ids: string[] }
  'track.update': { ids: string[]; fields: TrackEditFields; writeTags?: boolean }
  'track.updateFromFiles': { ids: string[]; artistSeparator: ArtistSeparator }
  'track.writeToFiles': { ids: string[] }
  'track.import': {
    paths: string[]
    playlistId?: string | null
    artwork?: boolean
    artistSeparator: ArtistSeparator
  }
  'cue.setHot': { id: string; kind: number; ms: number; endMs?: number | null }
  'cue.addMemory': { id: string; ms: number; endMs?: number | null }
  'cue.placeAuto': { id: string; hot: boolean; kinds: number[]; startsMs: number[] }
  'cue.clear': { ids: string[]; memory: boolean; hot: boolean }
  'cue.delete': { id: string; cueId: string }
  'cue.setColor': { id: string; cueId: string; colorIndex?: number | null }
  'playlist.add': { id: string; trackIds: string[] }
  'playlist.remove': { id: string; trackIds: string[] }
  'playlist.move': { id: string; trackIds: string[]; index: number }
  'playlist.treeMove': { id: string; parent: string; index: number }
  'playlist.create': { name: string; parentId?: string | null; folder: boolean; trackIds: string[] }
  'playlist.rename': { id: string; name: string }
  'playlist.delete': { id: string }
  'tag.add': { id: string; trackIds: string[] }
  'tag.remove': { id: string; trackIds: string[] }
  'beatgrid.set': {
    id: string
    times: number[]
    beats: number[]
    bpms: number[]
    cues?: { id: string; start: number; end: number | null }[]
  }
  'track.setPhrases': { id: string; phrases: { firstBeat: number; kind: string }[] }
  'track.applyAnalysis': {
    id: string
    result: {
      beats?: number[][]
      waveform: string
      key?: { tonic: number; minor: boolean } | null
      sections?: { firstBeat: number; kind: string }[]
      bpm?: number
      duration?: number
    }
    options?: { overwrite?: boolean; grid?: boolean; key?: boolean }
  }
  'track.convert': {
    ids: string[]
    preset: { format: string; sampleRate?: number; bitDepth?: number; bitrate?: number }
    mode: ConvertMode
  }
  'track.relocate': { moves: Record<string, string> }
  'usb.eject': { volumeId: string }
  'usb.format': { volumeId: string }
  'usb.syncReview': { volumeId: string; playlistIds: string[]; convert?: SyncConversion }
  'usb.sync': { volumeId: string; playlistIds: string[]; review?: SyncDecisions; convert?: SyncConversion }
  'usb.syncCancel': undefined
  'usb.recoveryStatus': { volumeId: string }
  'usb.recover': { volumeId: string }
  'usb.import': {
    volumeId: string
    folder?: string | null
    policy?: PlaylistPolicy
    artistSeparator: ArtistSeparator
  }
}

export type EngineMethod = keyof EngineCommandParams

export type EngineCallArgs = {
  [Method in EngineMethod]: undefined extends EngineCommandParams[Method]
    ? [method: Method, params?: EngineCommandParams[Method]]
    : [method: Method, params: EngineCommandParams[Method]]
}[EngineMethod]
