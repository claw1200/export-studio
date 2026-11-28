import type { SectionKind } from '../../../../preload/analysis'
import { api } from '../api'
import { nearestBeatIndex } from '../beat'
import { ipcErrorMessage } from '../ipcError'
import { kindOfLabel, writtenLabel } from '../phraseKinds'
import type { Beatgrid, Phrase } from '../types'
import type { TrackSession } from './session.svelte'

/** A phrase's start: an index into the track's grid, and what kind of phrase begins there. */
export interface PhraseStart {
  beat: number
  kind: SectionKind
}

const HISTORY_LIMIT = 200

const sameStarts = (a: readonly PhraseStart[], b: readonly PhraseStart[]): boolean =>
  a.length === b.length && a.every((start, i) => start.beat === b[i].beat && start.kind === b[i].kind)

/** Phrase editing: the track's phrases held as starts on its grid, saved or discarded as a whole. */
export class PhraseEditor {
  editing = $state(false)
  draft = $state.raw<PhraseStart[]>([])
  /** Our analysis is filling the draft in. */
  finding = $state(false)
  error = $state<string | null>(null)
  private loaded: PhraseStart[] = []
  private undoStack = $state.raw<PhraseStart[][]>([])
  private redoStack = $state.raw<PhraseStart[][]>([])

  readonly dirty: boolean
  /** The draft as phrases to draw. */
  readonly phrases: Phrase[]
  /** Which of the draft's phrases the playhead is in, or -1 before the first. */
  readonly current: number

  constructor(
    private session: TrackSession,
    /** The playhead, in seconds. */
    private position: () => number,
    private grid: () => Beatgrid | null
  ) {
    this.dirty = $derived(!sameStarts(this.draft, this.loaded))
    this.phrases = $derived(this.draft.map((start) => ({ firstBeat: start.beat + 1, label: writtenLabel(start.kind) })))
    this.current = $derived(this.draft.findLastIndex((start) => start.beat <= this.playheadBeat()))
  }

  get canEdit(): boolean {
    return !!this.grid()?.times.length && !!this.session.detail
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  get currentKind(): SectionKind | null {
    return this.draft[this.current]?.kind ?? null
  }

  begin(): void {
    if (!this.canEdit) return
    this.loaded = (this.session.detail?.phrases ?? []).map((phrase) => ({
      beat: phrase.firstBeat - 1,
      kind: kindOfLabel(phrase.label)
    }))
    this.draft = this.loaded
    this.undoStack = []
    this.redoStack = []
    this.error = null
    this.editing = true
  }

  cancel(): void {
    this.editing = false
    this.draft = []
  }

  async save(): Promise<void> {
    if (!this.dirty) return this.cancel()
    const phrases = this.draft.map((start) => ({ firstBeat: start.beat, kind: start.kind }))
    const saved = await this.session.edit(
      (id) => api.setPhrases(id, phrases),
      (detail, written) => ({ ...detail, phrases: written })
    )
    if (saved) this.cancel()
  }

  /** Starts a phrase on the beat nearest the playhead, of the kind of the phrase it splits. */
  split(): void {
    const beat = this.playheadBeat()
    if (this.draft.some((start) => start.beat === beat)) return
    const kind = this.currentKind ?? 'intro'
    this.change([...this.draft, { beat, kind }])
  }

  /** Takes away the start of the phrase the playhead is in, so it joins the one before. */
  join(): void {
    if (this.current < 0) return
    this.change(this.draft.filter((_, i) => i !== this.current))
  }

  setKind(kind: SectionKind): void {
    if (this.current < 0) {
      this.change([...this.draft, { beat: this.playheadBeat(), kind }])
      return
    }
    this.change(this.draft.map((start, i) => (i === this.current ? { ...start, kind } : start)))
  }

  /** Moves the start of the phrase the playhead is in by `beats`, stopping short of its neighbours. */
  move(beats: number): void {
    const at = this.current
    if (at < 0) return
    const low = at > 0 ? this.draft[at - 1].beat + 1 : 0
    const high = (this.draft[at + 1]?.beat ?? this.grid()?.times.length ?? 1) - 1
    const beat = Math.max(low, Math.min(high, this.draft[at].beat + beats))
    if (beat === this.draft[at].beat) return
    this.change(this.draft.map((start, i) => (i === at ? { ...start, beat } : start)))
  }

  /** Replaces the draft with the sections our analysis finds, which can be undone. */
  async fillFromAnalysis(): Promise<void> {
    const id = this.session.track?.id
    if (!id || this.finding) return
    this.finding = true
    this.error = null
    try {
      const sections = await window.api.trackSections(id)
      if (this.editing && this.session.track?.id === id) {
        this.change(sections.map((section) => ({ beat: section.firstBeat, kind: section.kind })))
      }
    } catch (err) {
      this.error = ipcErrorMessage(err)
    } finally {
      this.finding = false
    }
  }

  undo(): void {
    const previous = this.undoStack.at(-1)
    if (!previous) return
    this.redoStack = [...this.redoStack, this.draft]
    this.undoStack = this.undoStack.slice(0, -1)
    this.draft = previous
  }

  redo(): void {
    const next = this.redoStack.at(-1)
    if (!next) return
    this.undoStack = [...this.undoStack, this.draft]
    this.redoStack = this.redoStack.slice(0, -1)
    this.draft = next
  }

  private change(starts: PhraseStart[]): void {
    this.undoStack = [...this.undoStack, this.draft].slice(-HISTORY_LIMIT)
    this.redoStack = []
    this.draft = [...starts].sort((a, b) => a.beat - b.beat)
  }

  private playheadBeat(): number {
    const times = this.grid()?.times ?? []
    return times.length ? nearestBeatIndex(times, this.position() * 1000) : 0
  }
}
