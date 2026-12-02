import { api } from '../api'
import { browserPreviews } from '../browserPreview.svelte'
import type { Cue } from '../types'
import type { GridEditor } from './grid.svelte'
import type { TrackSession } from './session.svelte'
import { isDeviceTrack } from '../trackIds'

/** Library writes to the track's hot cues and memory cues. */
export class CueEditor {
  constructor(
    private session: TrackSession,
    private grid: GridEditor
  ) {}

  /** With `endMs` the hot cue is a loop. */
  setHotCue(kind: number, ms: number, endMs: number | null = null): Promise<void> {
    return this.write((id) => api.setHotCue(id, kind, ms, endMs))
  }

  /** With `endMs` the memory cue is a loop. */
  addMemoryCue(ms: number, endMs: number | null = null): Promise<void> {
    return this.write((id) => api.addMemoryCue(id, ms, endMs))
  }

  deleteCue(cue: Cue): Promise<void> {
    return this.write((id) => api.deleteCue(id, cue.id))
  }

  setCueColor(cue: Cue, colorIndex: number | null): Promise<void> {
    return this.write((id) => api.setCueColor(id, cue.id, colorIndex))
  }

  get canWrite(): boolean {
    return !!this.session.detail && !this.grid.editing && !isDeviceTrack(this.session.track?.id)
  }

  private async write(write: (id: string) => Promise<Cue[]>): Promise<void> {
    if (!this.canWrite) return
    const id = this.session.track?.id
    const cues = await this.session.edit(write, (detail, next) => ({ ...detail, cues: next }))
    if (id && cues) browserPreviews.noteCues(id, cues)
  }
}
