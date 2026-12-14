import type { AutoCueFinished, AutoCueProgress, AutoCueRequest, CueSort } from '../../../preload/autoCue'
import { isOwnCue } from '../../../shared/cues'
import { ANALYSIS_CONCURRENCY } from './analysis.svelte'
import { api } from './api'
import type { Library } from './library.svelte'
import { ipcErrorMessage } from './ipcError'
import { Listeners } from './listeners'
import type { Track } from './types'
import { isDeviceTrack } from './trackIds'

const settled = (progress: AutoCueProgress): number => progress.done + progress.failed

/** A run waiting on the DJ to agree to lose the cues they placed on some of its tracks. */
export interface AutoCueReplacing {
  request: AutoCueRequest
  ownCued: number
}

/** Auto cue runs started from the library, and their progress in the main process. */
export class AutoCue {
  progress = $state.raw<AutoCueProgress | null>(null)
  replacing = $state.raw<AutoCueReplacing | null>(null)
  running = $derived(
    !!this.progress && !this.progress.error && (this.progress.learning || settled(this.progress) < this.progress.total)
  )
  private finished = new Listeners<[finished: AutoCueFinished]>()
  private batchDone = new Listeners<[progress: AutoCueProgress]>()

  constructor(private library: Library) {
    window.api.onAutoCue((progress) => {
      this.progress = progress
      if (progress.finished) this.finished.notify(progress.finished)
      if (!this.running) this.batchDone.notify(progress)
    })
  }

  get settled(): number {
    return this.progress ? settled(this.progress) : 0
  }

  onFinished(listener: (finished: AutoCueFinished) => void): () => void {
    return this.finished.add(listener)
  }

  onBatchDone(listener: (progress: AutoCueProgress) => void): () => void {
    return this.batchDone.add(listener)
  }

  /**
   * Learns from the cue palette and cues `tracks`, telling the user why when it can't start. When
   * some of them carry cues of the sort the DJ placed, it waits in `replacing` until `confirm`.
   */
  async run(tracks: Track[], sort: CueSort): Promise<void> {
    const trackIds = tracks.filter((t) => t.collected !== false && !isDeviceTrack(t.id)).map((t) => t.id)
    const paletteIds = this.library.cuePalette.ids
    if (!trackIds.length) return
    if (!this.library.writable) return this.library.notify('Unlock editing to auto cue tracks')
    if (!paletteIds.length) return this.library.notify('Add tracks you have cued to the cue palette first')
    if (this.running) return this.library.notify('Auto cue is already running')
    const request = { trackIds, paletteIds, sort, concurrency: ANALYSIS_CONCURRENCY.value }
    try {
      const ownCued = (await api.trackCues(trackIds)).filter(({ cues }) =>
        cues.some((cue) => cue.kind === sort && isOwnCue(cue))
      ).length
      if (ownCued) this.replacing = { request, ownCued }
      else this.start(request)
    } catch (err) {
      this.library.notify(ipcErrorMessage(err), 'error')
    }
  }

  confirm(): void {
    if (this.replacing) this.start(this.replacing.request)
    this.replacing = null
  }

  dismiss(): void {
    this.replacing = null
  }

  private start(request: AutoCueRequest): void {
    window.api.autoCue(request).catch((err) => this.library.notify(ipcErrorMessage(err), 'error'))
  }

  cancel(): void {
    void window.api.cancelAutoCue()
  }
}
