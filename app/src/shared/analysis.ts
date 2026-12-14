export const MAX_ANALYSIS_CONCURRENCY = 8

export function clampConcurrency(tracksAtOnce: number): number {
  return Math.max(1, Math.min(MAX_ANALYSIS_CONCURRENCY, Math.round(tracksAtOnce) || 1))
}
