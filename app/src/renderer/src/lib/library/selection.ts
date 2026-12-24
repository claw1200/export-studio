/** Selected row ids. `focused` is the row the keys move from; `anchor` is where a range starts. */
export type RowSelection = { ids: ReadonlySet<string>; focused: string | null; anchor: string | null }

export const NOTHING_SELECTED: RowSelection = { ids: new Set(), focused: null, anchor: null }

export function selectedOnly(id: string): RowSelection {
  return { ids: new Set([id]), focused: id, anchor: id }
}

/** Adds or removes `id`. The last selected row stays selected. */
export function withToggled({ ids, focused }: RowSelection, id: string): RowSelection {
  const next = new Set(ids)
  if (next.has(id) && next.size > 1) {
    next.delete(id)
    return { ids: next, focused: focused === id ? ([...next].at(-1) ?? null) : focused, anchor: id }
  }
  next.add(id)
  return { ids: next, focused: id, anchor: id }
}

/** The rows from the anchor to `id`, in `order`. */
export function extendedTo(selection: RowSelection, order: readonly string[], id: string): RowSelection {
  const from = order.indexOf(selection.anchor ?? selection.focused ?? '')
  const to = order.indexOf(id)
  if (from < 0 || to < 0) return selectedOnly(id)
  const [lo, hi] = from < to ? [from, to] : [to, from]
  return { ids: new Set(order.slice(lo, hi + 1)), focused: id, anchor: selection.anchor }
}

export function allSelected(selection: RowSelection, order: readonly string[]): RowSelection {
  if (!order.length) return selection
  const ids = new Set(order)
  const focused = selection.focused && ids.has(selection.focused) ? selection.focused : order[0]
  return { ...selection, ids, focused }
}

export type ClickIntent = 'extend' | 'toggle' | 'selectOnRelease' | 'select'

type ClickKeys = Pick<MouseEvent, 'shiftKey' | 'metaKey' | 'ctrlKey'>

/** A click inside a selection of several waits for the release, so the selection can be dragged. */
export function clickIntent(keys: ClickKeys, isMac: boolean, clickedInsideSeveral: boolean): ClickIntent {
  if (keys.shiftKey) return 'extend'
  if (isMac ? keys.metaKey : keys.ctrlKey) return 'toggle'
  return clickedInsideSeveral ? 'selectOnRelease' : 'select'
}
