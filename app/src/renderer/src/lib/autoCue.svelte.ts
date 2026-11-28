import type { AutoCueFinished, AutoCueProgress, CueSort } from '../../../preload/autoCue'
import type { Library } from './library.svelte'
import { ipcErrorMessage } from './ipcError'
import { Listeners } from './listeners'
import type { Track } from './types'
import { isDeviceTrack } from './trackIds'

const settled = (progress: AutoCueProgress): number => progress.done + progress.skipped + progress.failed

/** Auto cue runs started from the library, and their progress in the main process. */
export class AutoCue {
  progress = $state.raw<AutoCueProgress | null>(null)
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

  onFinished(listener: (finished: AutoCueFinished) => void): () => void {
    return this.finished.add(listener)
  }

  onBatchDone(listener: (progress: AutoCueProgress) => void): () => void {
    return this.batchDone.add(listener)
  }

  /** Learns from the cue palette and cues `tracks`, telling the user why when it can't start. */
  run(tracks: Track[], sort: CueSort): void {
    const trackIds = tracks.filter((t) => t.collected !== false && !isDeviceTrack(t.id)).map((t) => t.id)
    const paletteIds = this.library.cuePalette.ids
    if (!trackIds.length) return
    if (!this.library.writable) return this.library.notify('Unlock editing to auto cue tracks')
    if (!paletteIds.length) return this.library.notify('Add tracks you have cued to the cue palette first')
    if (this.running) return this.library.notify('Auto cue is already running')
    window.api
      .autoCue({ trackIds, paletteIds, sort })
      .catch((err) => this.library.notify(ipcErrorMessage(err), 'error'))
  }

  cancel(): void {
    void window.api.cancelAutoCue()
  }
}
