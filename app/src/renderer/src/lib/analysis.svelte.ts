import type { AnalysisOptions, AnalysisProgress, GridMode } from '../../../preload/analysis'
import { Listeners } from './listeners'
import {
  defineSetting,
  flag,
  formerField,
  isPlainObject,
  oneOf,
  type Parse,
  type Setting,
  wholeNumberIn
} from './settings'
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

function analysisSetting<K extends keyof AnalysisSettings>(
  field: K,
  { label, description, parse }: { label: string; description: string; parse: Parse<AnalysisSettings[K]> }
): Setting<AnalysisSettings[K]> {
  return defineSetting(`analysis.${field}`, {
    tab: 'analysis',
    label,
    description,
    parse,
    default: DEFAULT_ANALYSIS_SETTINGS[field],
    formerKeys: [formerField(FORMER_KEY, field, parse)]
  })
}

export const AUTO_ANALYSE = analysisSetting('auto', {
  label: 'Analyse imported tracks',
  description: 'Work out the beatgrid, tempo, key and phrases of new tracks as soon as they are imported.',
  parse: flag
})
export const GRID_MODE = analysisSetting('gridMode', {
  label: 'Grid',
  description:
    'Normal fits one tempo to the whole track. Dynamic follows tempo changes, for live recordings and tracks that speed up.',
  parse: oneOf<GridMode>(['normal', 'dynamic'])
})
export const BPM_RANGE = defineSetting('analysis.bpmRange', {
  tab: 'analysis',
  label: 'BPM range',
  description: 'The tempo during track analysis is always picked inside this range.',
  format: `[lowest, highest] BPM, one of ${BPM_RANGES.map(([lo, hi]) => `[${lo}, ${hi}]`).join(', ')}.`,
  parse: parseBpmRange,
  default: [DEFAULT_ANALYSIS_SETTINGS.minBpm, DEFAULT_ANALYSIS_SETTINGS.maxBpm],
  formerKeys: [
    {
      key: FORMER_KEY,
      parse: (raw) => (isPlainObject(raw) ? parseBpmRange([raw.minBpm, raw.maxBpm]) : undefined)
    }
  ]
})
export const HIGH_PRECISION = analysisSetting('highPrecision', {
  label: 'High precision',
  description:
    'Put each beat on the start of the kick or snare, to the millisecond. Off places beats from the onset curve, which is a little less exact.',
  parse: flag
})
export const ROUND_BPM = analysisSetting('roundBpm', {
  label: 'Round BPM',
  description: 'Snap the tempo to a whole number when it is within 0.05 BPM of one, as most produced music is.',
  parse: flag
})
export const DETECT_KEY = analysisSetting('key', {
  label: 'Detect key',
  description: 'Work out the musical key as well as the beatgrid.',
  parse: flag
})
export const DETECT_PHRASES = analysisSetting('phrases', {
  label: 'Detect phrases',
  description: 'Find each intro, build, drop, breakdown and outro, and save them as rekordbox phrases.',
  parse: flag
})
export const ANALYSIS_CONCURRENCY = analysisSetting('concurrency', {
  label: 'Tracks analysed at once',
  description: 'More is faster on machines with many cores, but leaves less for playback.',
  parse: wholeNumberIn(1, MAX_CONCURRENCY)
})

function storedSettings(): AnalysisSettings {
  const [minBpm, maxBpm] = BPM_RANGE.value
  return {
    auto: AUTO_ANALYSE.value,
    gridMode: GRID_MODE.value,
    minBpm,
    maxBpm,
    highPrecision: HIGH_PRECISION.value,
    roundBpm: ROUND_BPM.value,
    key: DETECT_KEY.value,
    phrases: DETECT_PHRASES.value,
    concurrency: ANALYSIS_CONCURRENCY.value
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
    AUTO_ANALYSE.set(s.auto)
    GRID_MODE.set(s.gridMode)
    BPM_RANGE.set([s.minBpm, s.maxBpm])
    HIGH_PRECISION.set(s.highPrecision)
    ROUND_BPM.set(s.roundBpm)
    DETECT_KEY.set(s.key)
    DETECT_PHRASES.set(s.phrases)
    ANALYSIS_CONCURRENCY.set(s.concurrency)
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
