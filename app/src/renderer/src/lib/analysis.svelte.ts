import type { AnalysisOptions, AnalysisProgress, GridMode } from '../../../preload/analysis'
import { Listeners } from './listeners'
import { defineSetting, flag, formerField, isPlainObject, numberIn, oneOf, type Parse, type Setting } from './settings'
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

const FORMER_KEY = 'analysisSettings'

type BpmRange = readonly [minBpm: number, maxBpm: number]

const parseBpmRange: Parse<BpmRange> = (raw) =>
  Array.isArray(raw) ? BPM_RANGES.find(([lo, hi]) => lo === raw[0] && hi === raw[1]) : undefined

const parseConcurrency: Parse<number> = (raw) => {
  const concurrency = numberIn(1, MAX_CONCURRENCY)(raw)
  return concurrency === undefined ? undefined : Math.round(concurrency)
}

function analysisSetting<K extends keyof AnalysisSettings>(
  field: K,
  parse: Parse<AnalysisSettings[K]>
): Setting<AnalysisSettings[K]> {
  return defineSetting(`analysis.${field}`, {
    tab: 'analysis',
    parse,
    default: DEFAULT_ANALYSIS_SETTINGS[field],
    formerKeys: [formerField(FORMER_KEY, field, parse)]
  })
}

const AUTO = analysisSetting('auto', flag)
const GRID_MODE = analysisSetting('gridMode', oneOf<GridMode>(['normal', 'dynamic']))
const BPM_RANGE = defineSetting('analysis.bpmRange', {
  tab: 'analysis',
  parse: parseBpmRange,
  default: [DEFAULT_ANALYSIS_SETTINGS.minBpm, DEFAULT_ANALYSIS_SETTINGS.maxBpm],
  formerKeys: [
    {
      key: FORMER_KEY,
      parse: (raw) => (isPlainObject(raw) ? parseBpmRange([raw.minBpm, raw.maxBpm]) : undefined)
    }
  ]
})
const HIGH_PRECISION = analysisSetting('highPrecision', flag)
const ROUND_BPM = analysisSetting('roundBpm', flag)
const KEY = analysisSetting('key', flag)
const PHRASES = analysisSetting('phrases', flag)
const CONCURRENCY = analysisSetting('concurrency', parseConcurrency)

function storedSettings(): AnalysisSettings {
  const [minBpm, maxBpm] = BPM_RANGE.value
  return {
    auto: AUTO.value,
    gridMode: GRID_MODE.value,
    minBpm,
    maxBpm,
    highPrecision: HIGH_PRECISION.value,
    roundBpm: ROUND_BPM.value,
    key: KEY.value,
    phrases: PHRASES.value,
    concurrency: CONCURRENCY.value
  }
}

export function analysable(track: Track): boolean {
  return !track.missing && !track.streaming && !isDeviceTrack(track.id)
}

/** Analysis settings, and the progress of the analysis running in the main process. */
export class Analysis {
  settings = $state<AnalysisSettings>(storedSettings())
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
    const s = this.settings
    AUTO.set(s.auto)
    GRID_MODE.set(s.gridMode)
    BPM_RANGE.set([s.minBpm, s.maxBpm])
    HIGH_PRECISION.set(s.highPrecision)
    ROUND_BPM.set(s.roundBpm)
    KEY.set(s.key)
    PHRASES.set(s.phrases)
    CONCURRENCY.set(s.concurrency)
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
