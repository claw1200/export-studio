/** The comment the engine gives cues it places automatically; rb-library's `AUTO_CUE_COMMENT`. */
export const AUTO_CUE_COMMENT = 'Auto cue'

/** A cue the DJ placed, rather than auto cue. */
export const isOwnCue = (cue: { comment: string }): boolean => cue.comment !== AUTO_CUE_COMMENT
