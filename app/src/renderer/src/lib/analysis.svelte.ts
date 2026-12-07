import type { AnalysisOptions, AnalysisProgress, GridMode } from '../../../preload/analysis'
import { Listeners } from './listeners'
import { defineSetting } from './settings'
import type { Track } from './types'
import { isDeviceTrack } from './trackIds'

/** The tempo ranges rekordbox offers, as the lowest and highest BPM the analysis may pick. */
export const BPM_RANGES: readonly (readonly [number, number])[] = [
  [58, 115],
  [70, 180],
  [78, 155],
  [88, 175],
  [98, 195],
  [118, 235]
]

export const MAX_CONCURRENCY = 4

export interface AnalysisSettings {
  /** Analyse tracks as soon as they are imported. */
  auto: boolean
  gridMode: GridMode
  minBpm: number
  maxBpm: number
  highPrecision: boolean
  roundBpm: boolean
  key: boolean
  phrases: boolean
  concurrency: number
}

export const DEFAULT_ANALYSIS_SETTINGS: Readonly<AnalysisSettings> = {
  auto: true,
  gridMode: 'normal',
  minBpm: 88,
  maxBpm: 175,
  highPrecision: true,
  roundBpm: true,
  key: true,
  phrases: true,
  concurrency: 3
}
const SETTING_KEYS = Object.keys(DEFAULT_ANALYSIS_SETTINGS) as (keyof AnalysisSettings)[]

function parseAnalysisSettings(raw: unknown): AnalysisSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const stored = raw as Partial<AnalysisSettings>
  const out = { ...DEFAULT_ANALYSIS_SETTINGS }
  for (const key of SETTING_KEYS) {
    if (typeof stored[key] === typeof DEFAULT_ANALYSIS_SETTINGS[key]) Object.assign(out, { [key]: stored[key] })
  }
  if (!BPM_RANGES.some(([lo, hi]) => lo === out.minBpm && hi === out.maxBpm)) {
    out.minBpm = DEFAULT_ANALYSIS_SETTINGS.minBpm
    out.maxBpm = DEFAULT_ANALYSIS_SETTINGS.maxBpm
  }
  if (out.gridMode !== 'normal' && out.gridMode !== 'dynamic') out.gridMode = DEFAULT_ANALYSIS_SETTINGS.gridMode
  out.concurrency = Math.max(1, Math.min(MAX_CONCURRENCY, Math.round(out.concurrency)))
  return out
}

const ANALYSIS_SETTINGS = defineSetting('analysisSettings', {
  tab: 'analysis',
  parse: parseAnalysisSettings,
  default: DEFAULT_ANALYSIS_SETTINGS
})

export function analysable(track: Track): boolean {
  return !track.missing && !track.streaming && !isDeviceTrack(track.id)
}

/** Analysis settings, and the progress of the analysis running in the main process. */
export class Analysis {
  settings = $state<AnalysisSettings>({ ...ANALYSIS_SETTINGS.value })
  progress = $state.raw<AnalysisProgress | null>(null)
  running = $derived(!!this.progress && this.progress.done + this.progress.failed < this.progress.total)
  /** The most recent failure in this batch. */
  lastError = $state<string | null>(null)
  private finished = new Listeners<[track: Track | null, id: string, error?: string]>()
  private batchDone = new Listeners<[analysed: number, failed: number, error: string | null]>()

  constructor() {
    window.api.onAnalysis((progress) => {
      const starting = !this.running
      this.progress = progress
      if (starting) this.lastError = null
      const finished = progress.finished
      if (!finished) return
      if (finished.error) this.lastError = finished.error
      this.finished.notify((finished.track as Track) ?? null, finished.id, finished.error)
      if (!this.running) this.batchDone.notify(progress.done, progress.failed, this.lastError)
    })
  }

  onBatchDone(listener: (analysed: number, failed: number, error: string | null) => void): () => void {
    return this.batchDone.add(listener)
  }

  set<K extends keyof AnalysisSettings>(key: K, value: AnalysisSettings[K]): void {
    this.settings[key] = value
    this.save()
  }

  private save(): void {
    ANALYSIS_SETTINGS.set($state.snapshot(this.settings))
  }

  get settingsAreDefault(): boolean {
    return SETTING_KEYS.every((key) => this.settings[key] === DEFAULT_ANALYSIS_SETTINGS[key])
  }

  resetSettings(): void {
    this.settings = { ...DEFAULT_ANALYSIS_SETTINGS }
    this.save()
  }

  setRange(minBpm: number, maxBpm: number): void {
    this.set('minBpm', minBpm)
    this.set('maxBpm', maxBpm)
  }

  options(s: AnalysisSettings = this.settings): AnalysisOptions {
    return {
      grid: true,
      key: s.key,
      phrases: s.phrases,
      gridMode: s.gridMode,
      minBpm: s.minBpm,
      maxBpm: s.maxBpm,
      highPrecision: s.highPrecision,
      roundBpm: s.roundBpm,
      overwrite: true
    }
  }

  onFinished(listener: (track: Track | null, id: string, error?: string) => void): () => void {
    return this.finished.add(listener)
  }

  analyse(tracks: Track[], settings: AnalysisSettings = this.settings): void {
    const wanted = tracks.filter(analysable)
    if (!wanted.length) return
    const options = this.options(settings)
    void window.api.analyse(
      wanted.map((t) => ({ id: t.id, options })),
      settings.concurrency
    )
  }

  /** Analyse freshly imported tracks that have no analysis yet, when that is switched on. */
  afterImport(tracks: Track[]): void {
    if (this.settings.auto) this.analyse(tracks.filter((t) => !t.analysed))
  }

  cancel(): void {
    void window.api.cancelAnalysis()
  }
}
