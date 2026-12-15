import type { WidthFraction } from '../waveform/frame'
import type { Seconds } from './clock'

export const PLAYHEAD_RETURNS_AT: WidthFraction = 0.9

export const PLAYHEAD_PLACES = { centre: 1 / 2, leftThird: 1 / 3, leftEdge: 1 / 10 } satisfies Record<
  string,
  WidthFraction
>
export type PlayheadPlace = keyof typeof PLAYHEAD_PLACES

export interface PlayheadMotion {
  restingAt: WidthFraction
  playheadShare: number
}

export interface PlayheadView {
  position: Seconds
  visibleSpan: Seconds
  scrubbing: boolean
}

/** A run of steady motion, from where the playhead was last placed. */
export interface Sweep {
  from: Seconds
  playheadFrom: WidthFraction
  visibleSpan: Seconds
  motion: PlayheadMotion
}

export interface ShownPlayhead {
  sweep: Sweep
  position: Seconds
  slideOffset: WidthFraction
}

export type PlayheadMove = { kind: 'continue' } | { kind: 'place' | 'slide'; to: WidthFraction }

export function sweptPlayheadAt(sweep: Sweep, position: Seconds): WidthFraction {
  return sweep.playheadFrom + (sweep.motion.playheadShare * (position - sweep.from)) / sweep.visibleSpan
}

export function sweptWindowStart(sweep: Sweep, position: Seconds): Seconds {
  const firstStart = sweep.from - sweep.playheadFrom * sweep.visibleSpan
  return firstStart + (1 - sweep.motion.playheadShare) * (position - sweep.from)
}

function sameMotion(a: PlayheadMotion, b: PlayheadMotion): boolean {
  return a.restingAt === b.restingAt && a.playheadShare === b.playheadShare
}

export function nextPlayheadMove(
  shown: ShownPlayhead | null,
  view: PlayheadView,
  motion: PlayheadMotion
): PlayheadMove {
  if (!shown || !sameMotion(shown.sweep.motion, motion)) return { kind: 'place', to: motion.restingAt }

  const { sweep, position, slideOffset } = shown
  const settledAt = sweptPlayheadAt(sweep, position)
  const zoomed = sweep.visibleSpan !== view.visibleSpan
  if (view.scrubbing || zoomed) return { kind: 'place', to: settledAt + slideOffset }

  const landsAt = settledAt + (view.position - position) / view.visibleSpan
  const soughtOutOfView = landsAt < 0 || landsAt > 1
  if (soughtOutOfView) return { kind: 'place', to: motion.restingAt }

  if (sweptPlayheadAt(sweep, view.position) >= PLAYHEAD_RETURNS_AT) return { kind: 'slide', to: motion.restingAt }
  return { kind: 'continue' }
}
