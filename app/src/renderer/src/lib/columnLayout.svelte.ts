import {
  BROWSER_COLUMNS_KEY,
  COLUMN_LAYOUT_VERSION,
  COLUMNS,
  defaultColumnPrefs,
  gridMinWidth,
  gridTemplate,
  headingOffset,
  letStretch,
  moveColumn,
  orderColumns,
  readColumnPrefs,
  resetColumnWidth,
  resizeColumn,
  SHOWN_BY_DEFAULT,
  stretches,
  toggleColumn,
  type Column,
  type ColumnPrefs
} from './browserColumns'
import type { SortKey } from './library/sort'
import { getState, setState } from './settings'

export type ColumnLayoutOptions<Sort extends string> = {
  storageKey: string
  columns: Column<Sort>[]
  /** Ids in their default order. Every column is shown when left out. */
  shownByDefault?: string[]
  /** The columns as the view draws them now, where some can be left out or changed. */
  currentColumns?: () => Column<Sort>[]
}

export class ColumnLayout<Sort extends string = string> {
  readonly ordered: Column<Sort>[]
  readonly shown: Column<Sort>[]
  readonly template: string
  readonly minWidth: number

  private prefs: ColumnPrefs
  private resizing = $state.raw<{ column: Column<Sort>; startWidth: number; wasStretching: boolean } | null>(null)
  private readonly storageKey: string
  private readonly defaults: ColumnPrefs

  constructor({
    storageKey,
    columns,
    shownByDefault = columns.map((column) => column.id),
    currentColumns = () => columns
  }: ColumnLayoutOptions<Sort>) {
    this.storageKey = storageKey
    this.defaults = defaultColumnPrefs(columns, shownByDefault)
    this.prefs = $state.raw(readColumnPrefs(getState(storageKey), columns, shownByDefault))
    this.ordered = $derived(orderColumns(currentColumns(), this.prefs.order))
    this.shown = $derived(this.ordered.filter((column) => !this.isHidden(column.id)))
    this.template = $derived(gridTemplate(this.shown, this.prefs))
    this.minWidth = $derived(gridMinWidth(this.shown, this.prefs))
  }

  get resizingId(): string | undefined {
    return this.resizing?.column.id
  }

  isHidden(id: string): boolean {
    return this.prefs.hidden.includes(id)
  }

  headingOffset(index: number): number {
    return headingOffset(this.shown, index, this.prefs)
  }

  toggle(id: string): void {
    this.prefs = toggleColumn(this.prefs, id, this.shown.length)
    this.save()
  }

  reset(): void {
    this.prefs = this.defaults
    this.save()
  }

  move(id: string, gap: number): void {
    const shownIds = this.shown.map((column) => column.id)
    const moved = moveColumn(this.prefs, id, gap, shownIds)
    if (moved === this.prefs) return
    this.prefs = moved
    this.save()
  }

  startResize(column: Column<Sort>, measuredWidth: number): void {
    const wasStretching = stretches(column, this.prefs)
    this.prefs = resizeColumn(this.prefs, column, measuredWidth)
    this.resizing = { column, startWidth: this.prefs.widths[column.id], wasStretching }
  }

  resizeBy(distance: number): void {
    if (!this.resizing) return
    const { column, startWidth } = this.resizing
    this.prefs = resizeColumn(this.prefs, column, startWidth + distance)
  }

  endResize(): void {
    if (!this.resizing) return
    const { column, startWidth, wasStretching } = this.resizing
    this.resizing = null
    const unchanged = this.prefs.widths[column.id] === startWidth
    if (wasStretching && unchanged) this.prefs = letStretch(this.prefs, column)
    this.save()
  }

  resetWidth(column: Column<Sort>): void {
    this.prefs = resetColumnWidth(this.prefs, column)
    this.save()
  }

  private save(): void {
    setState(this.storageKey, JSON.stringify({ layout: COLUMN_LAYOUT_VERSION, ...this.prefs }))
  }
}

/** Every view of tracks shares one order, set of widths and choice of hidden columns. */
export function trackColumnLayout(currentColumns: () => Column<SortKey>[]): ColumnLayout<SortKey> {
  return new ColumnLayout({
    storageKey: BROWSER_COLUMNS_KEY,
    columns: COLUMNS,
    shownByDefault: SHOWN_BY_DEFAULT,
    currentColumns
  })
}
