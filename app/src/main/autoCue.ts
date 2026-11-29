import { BrowserWindow, ipcMain } from 'electron'
import type { AutoCueFinished, AutoCueProgress, AutoCueRequest, CueSort } from '../preload/autoCue'
import { AUTO_CUE_COMMENT } from '../shared/cues'
import { nativeBuild, type NativeCuedTrack, type NativeGrid, type NativeModule } from './audio/native'
import { CueStyleCache } from './cueStyleCache'
import type { Library } from './library'

const CONCURRENCY = 3

interface DetailCue {
  kind: 'hot' | 'memory'
  slot: number
  start: number
  comment: string
}

interface Detail {
  cues: DetailCue[]
  beatgrid: NativeGrid | null
}

const ofSort = (cue: DetailCue, sort: CueSort): boolean => cue.kind === sort
const isOwn = (cue: DetailCue): boolean => cue.comment !== AUTO_CUE_COMMENT

/**
 * Learns a cue style from the palette's tracks, then places cues with it on other tracks a few at
 * a time and writes them, marked automatic. Tracks that already have the DJ's own cues of the
 * sort are left alone. Progress goes to every window on `autoCue:progress`.
 */
export class AutoCue {
  private progress: AutoCueProgress | null = null
  private queue: string[] = []
  private styles = new CueStyleCache()

  constructor(
    private library: Library,
    private native: () => NativeModule | null
  ) {}

  register(): void {
    ipcMain.handle('autoCue:run', (_e, request: AutoCueRequest) => this.run(request))
    ipcMain.handle('autoCue:learn', (_e, paletteIds: string[], sort: CueSort) => this.learn(paletteIds, sort))
    ipcMain.handle('autoCue:cancel', () => this.cancel())
  }

  private addon(): NativeModule {
    const native = this.native()
    if (!native) throw new Error('The analyser could not be loaded')
    return native
  }

  private async source(id: string): Promise<{ path: string; detail: Detail } | null> {
    const path = await this.library.call<string | null>('media.resolve', { kind: 'audio', id, size: '' })
    const detail = await this.library.call<Detail>('track.detail', { id })
    return path && detail.beatgrid?.times.length ? { path, detail } : null
  }

  /**
   * The style, as JSON, learnt from the DJ's own cues of `sort` on the palette's tracks, or kept
   * from the last time it was learnt from the same tracks, cues and learner.
   */
  private async learn(paletteIds: string[], sort: CueSort): Promise<string> {
    const tracks: NativeCuedTrack[] = []
    for (const id of paletteIds) {
      const found = await this.source(id)
      if (!found?.detail.beatgrid) continue
      const cues = found.detail.cues
        .filter((cue) => isOwn(cue) && ofSort(cue, sort))
        .map((cue) => ({ kind: cue.slot, startMs: cue.start }))
      if (cues.length) tracks.push({ path: found.path, grid: found.detail.beatgrid, cues })
    }
    if (!tracks.length) throw new Error(`No track in the cue palette has ${sort} cues to learn from`)
    const learntFrom = CueStyleCache.fingerprint({ learner: nativeBuild(), tracks })
    const kept = this.styles.style(sort, learntFrom)
    if (kept) return kept
    const style = await this.addon().learnCueStyle(tracks, sort === 'hot')
    this.styles.keep(sort, learntFrom, style)
    return style
  }

  private async run({ trackIds, paletteIds, sort }: AutoCueRequest): Promise<void> {
    if (this.progress) throw new Error('Auto cue is already running')
    this.progress = { learning: true, total: trackIds.length, done: 0, skipped: 0, failed: 0 }
    this.broadcast()
    let style: string
    try {
      style = await this.learn(paletteIds, sort)
    } catch (err) {
      this.progress = { ...this.progress, learning: false, error: (err as Error).message }
      this.broadcast()
      this.progress = null
      return
    }
    this.progress = { ...this.progress, learning: false }
    this.queue = [...trackIds]
    this.broadcast()
    await Promise.all(Array.from({ length: CONCURRENCY }, () => this.work(style, sort)))
    this.progress = null
  }

  private async work(style: string, sort: CueSort): Promise<void> {
    for (let id = this.queue.shift(); id != null; id = this.queue.shift()) {
      this.finish(await this.cue(id, style, sort))
    }
  }

  private async cue(id: string, style: string, sort: CueSort): Promise<AutoCueFinished> {
    try {
      const found = await this.source(id)
      if (!found?.detail.beatgrid) return { id, error: 'No beatgrid or audio file; analyse the track first' }
      if (found.detail.cues.some((cue) => isOwn(cue) && ofSort(cue, sort))) return { id, skipped: true }
      const placed = await this.addon().placeCues(found.path, found.detail.beatgrid, style)
      const cues = await this.library.call<unknown[]>('cue.placeAuto', {
        id,
        hot: sort === 'hot',
        kinds: placed.map((cue) => cue.kind),
        startsMs: placed.map((cue) => cue.startMs)
      })
      return { id, cues }
    } catch (err) {
      return { id, error: (err as Error).message }
    }
  }

  private finish(finished: AutoCueFinished): void {
    if (!this.progress) return
    this.progress = {
      ...this.progress,
      done: this.progress.done + (finished.cues ? 1 : 0),
      skipped: this.progress.skipped + (finished.skipped ? 1 : 0),
      failed: this.progress.failed + (finished.error ? 1 : 0)
    }
    this.broadcast(finished)
  }

  /** Drops the tracks still waiting. Those already being cued finish and are saved. */
  private cancel(): void {
    if (!this.progress) return
    this.progress = { ...this.progress, total: this.progress.total - this.queue.length }
    this.queue = []
    this.broadcast()
  }

  private broadcast(finished?: AutoCueFinished): void {
    if (!this.progress) return
    const progress: AutoCueProgress = { ...this.progress, ...(finished ? { finished } : {}) }
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('autoCue:progress', progress)
    }
  }
}
