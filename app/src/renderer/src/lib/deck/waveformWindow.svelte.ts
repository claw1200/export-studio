import { untrack } from 'svelte'
import { cubicInOut } from 'svelte/easing'
import { prefersReducedMotion, Tween } from 'svelte/motion'
import type { WidthFraction } from '../waveform/frame'
import type { Seconds } from './clock'
import type { WaveformPrefs } from './display.svelte'
import {
  nextPlayheadMove,
  type PlayheadMotion,
  type PlayheadView,
  type ShownPlayhead,
  type Sweep,
  sweptPlayheadAt,
  sweptWindowStart
} from './playheadMotion'

type Milliseconds = number

const LONGEST_SLIDE: Milliseconds = 400
const SLIDE_SHARE_OF_VISIBLE_SPAN = 0.1

function slideDuration(visibleSpan: Seconds): Milliseconds {
  if (prefersReducedMotion.current) return 0
  return Math.min(LONGEST_SLIDE, visibleSpan * 1000 * SLIDE_SHARE_OF_VISIBLE_SPAN)
}

/** The stretch of track one deck's detail waveform shows. */
export class WaveformWindow {
  private sweep = $state.raw<Sweep | null>(null)
  private position = $state<Seconds>(0)
  private readonly slideOffset = new Tween<WidthFraction>(0, { easing: cubicInOut })

  constructor(private readonly prefs: Pick<WaveformPrefs, 'playheadMotion'>) {}

  get start(): Seconds {
    if (!this.sweep) return 0
    return sweptWindowStart(this.sweep, this.position) - this.slideOffset.current * this.sweep.visibleSpan
  }

  get playheadAt(): WidthFraction {
    if (!this.sweep) return this.prefs.playheadMotion.restingAt
    return sweptPlayheadAt(this.sweep, this.position) + this.slideOffset.current
  }

  follow(view: PlayheadView): void {
    if (!(view.visibleSpan > 0)) return
    const motion = this.prefs.playheadMotion
    untrack(() => this.move(view, motion))
  }

  private get shown(): ShownPlayhead | null {
    return this.sweep && { sweep: this.sweep, position: this.position, slideOffset: this.slideOffset.current }
  }

  private move(view: PlayheadView, motion: PlayheadMotion): void {
    const move = nextPlayheadMove(this.shown, view, motion)
    this.position = view.position
    if (move.kind === 'continue') return
    const reached = this.sweep ? sweptPlayheadAt(this.sweep, view.position) : move.to
    this.sweep = { from: view.position, playheadFrom: move.to, visibleSpan: view.visibleSpan, motion }
    if (move.kind === 'slide') this.slideFrom(reached - move.to, view.visibleSpan)
    else this.setSlideOffset(0)
  }

  private slideFrom(offset: WidthFraction, visibleSpan: Seconds): void {
    this.setSlideOffset(offset)
    void this.slideOffset.set(0, { duration: slideDuration(visibleSpan) })
  }

  private setSlideOffset(offset: WidthFraction): void {
    void this.slideOffset.set(offset, { duration: 0 })
  }
}
