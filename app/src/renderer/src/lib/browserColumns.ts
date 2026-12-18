import type { SortKey } from './library/sort'

export type Column<Sort extends string = string> = {
  id: string
  name: string
  label: string
  width: number
  min: number
  max: number
  /** Width the cell content needs, in em of the row text. The column can't be narrower than this plus padding. */
  fit?: number
  fr?: number
  /** Always `width` wide, with no resize handle. */
  fixed?: boolean
  /** Drawn at least this wide, without changing the stored width. */
  minShown?: number
  align?: 'right' | 'center'
  sort?: Sort
  /** The heading starts over the column with this id when that column is directly before. */
  headingStartsOver?: string
  cellClass?: string
}

export type ColumnSort<Sort extends string = string> = { key: Sort; dir: 1 | -1 }

/** One whole cue star plus the visible edge of the two it overlaps when the column is narrow. */
const CUE_FIT = 1.12 + 2 * 0.36

export const COLUMNS: Column<SortKey>[] = [
  { id: 'index', name: '#', label: '#', width: 44, min: 36, max: 72, align: 'right', sort: 'position' },
  { id: 'color', name: 'Colour', label: 'Colour', width: 80, min: 20, max: 160, align: 'center', sort: 'color' },
  { id: 'art', name: 'Artwork', label: 'Artwork', width: 88, min: 32, max: 180, cellClass: 'relative h-full px-0' },
  { id: 'title', name: 'Title', label: 'Title', width: 220, min: 120, max: 640, fr: 2.2, sort: 'title' },
  { id: 'artist', name: 'Artist', label: 'Artist', width: 150, min: 80, max: 480, fr: 1.4, sort: 'artist' },
  { id: 'album', name: 'Album', label: 'Album', width: 120, min: 72, max: 480, fr: 1, sort: 'album' },
  { id: 'genre', name: 'Genre', label: 'Genre', width: 120, min: 56, max: 320, sort: 'genre' },
  { id: 'bpm', name: 'BPM', label: 'BPM', width: 64, min: 48, max: 120, align: 'right', sort: 'bpm' },
  { id: 'key', name: 'Key', label: 'Key', width: 52, min: 40, max: 120, align: 'center', sort: 'key' },
  { id: 'duration', name: 'Time', label: 'Time', width: 60, min: 48, max: 120, align: 'right', sort: 'duration' },
  {
    id: 'compat',
    name: 'Hardware',
    label: 'Hardware',
    // Just wide enough for the heading and its sort arrow.
    width: 84,
    min: 24,
    max: 180,
    fit: 0.8,
    align: 'center',
    sort: 'compat'
  },
  {
    id: 'wave',
    name: 'Waveform',
    label: 'Waveform',
    width: 184,
    min: 80,
    max: 480,
    sort: 'cueCount',
    cellClass: 'h-full px-1.5'
  },
  {
    id: 'cue',
    name: 'CUE',
    label: 'CUE',
    width: 72,
    min: 24,
    max: 110,
    fit: CUE_FIT,
    align: 'center',
    sort: 'cueStars'
  },
  { id: 'rating', name: 'Rating', label: 'Rating', width: 78, min: 64, max: 140, sort: 'rating' },
  { id: 'dateAdded', name: 'Added', label: 'Added', width: 92, min: 64, max: 180, sort: 'dateAdded' },
  { id: 'fileType', name: 'Type', label: 'Type', width: 58, min: 44, max: 120, sort: 'fileType' }
]

export const BROWSER_COLUMNS_KEY = 'browserColumns'
export const COLUMN_LAYOUT_VERSION = 3

/** Horizontal padding of a browser cell, in pixels. */
export const CELL_PADDING = 16

/** The narrowest a column can be at a row text size: its content, not its heading, sets the limit. */
export function minColumnWidth(column: Column, fontSize: number): number {
  if (!column.fit) return column.min
  return Math.min(column.max, Math.max(column.min, Math.ceil(column.fit * fontSize) + CELL_PADDING))
}

/** Track row height in the browser, in pixels. The default is the height rows had before it could change. */
export const ROW_HEIGHT_DEFAULT = 32
export const ROW_HEIGHT_MIN = 24
export const ROW_HEIGHT_MAX = 56
export const ROW_HEIGHT_STEP = 2
/** Row text size at the default height; everything in a row is sized in em from it. */
const ROW_FONT_DEFAULT = 12.5
const ROW_FONT_MIN = 10

/** Rounds a row height to the slider step and keeps it inside the range. */
export function clampRowHeight(height: number): number {
  if (!Number.isFinite(height)) return ROW_HEIGHT_DEFAULT
  const stepped = Math.round((height - ROW_HEIGHT_MIN) / ROW_HEIGHT_STEP) * ROW_HEIGHT_STEP + ROW_HEIGHT_MIN
  return Math.min(ROW_HEIGHT_MAX, Math.max(ROW_HEIGHT_MIN, stepped))
}

/** Rows in the alternative track style are taller than the chosen height, to fit two lines and a bigger cover. */
export const STACKED_ROW_SCALE = 1.5

/** Row height for the alternative track style. Text keeps the size of the chosen height. */
export function stackedRowHeight(height: number): number {
  return Math.round(clampRowHeight(height) * STACKED_ROW_SCALE)
}

export function parseRowHeight(raw: unknown): number | undefined {
  return typeof raw === 'number' && Number.isFinite(raw) ? clampRowHeight(raw) : undefined
}

/** Row text size for a row height, in pixels. It grows with the row and never drops below a readable size. */
export function rowFontSize(height: number): number {
  const size = (ROW_FONT_DEFAULT * clampRowHeight(height)) / ROW_HEIGHT_DEFAULT
  return Math.max(ROW_FONT_MIN, Math.round(size * 4) / 4)
}

export const SHOWN_BY_DEFAULT = [
  'index',
  'compat',
  'cue',
  'wave',
  'art',
  'title',
  'artist',
  'bpm',
  'key',
  'duration',
  'dateAdded'
]

const GROUP_COLUMN_WIDTH = 72

export type TrackTableStyle = {
  /** The alternative style, with the artist under the title and a square cover beside them. */
  stacked: boolean
  groupedByDuplicate: boolean
  numbered: boolean
  rowHeight: number
  fontSize: number
}

export function trackColumns(style: TrackTableStyle): Column<SortKey>[] {
  return COLUMNS.filter((column) => !(style.stacked && column.id === 'artist')).map((column) => ({
    ...column,
    min: minColumnWidth(column, style.fontSize),
    ...styleChanges(column, style)
  }))
}

function styleChanges(
  column: Column<SortKey>,
  { stacked, groupedByDuplicate, numbered, rowHeight }: TrackTableStyle
): Partial<Column<SortKey>> {
  switch (column.id) {
    case 'index':
      return {
        sort: numbered ? column.sort : undefined,
        ...(groupedByDuplicate && { label: 'Group', minShown: GROUP_COLUMN_WIDTH })
      }
    case 'art': {
      const squareCoverWidth = Math.min(column.max, rowHeight + CELL_PADDING)
      const croppedCoverMin = Math.min(column.max, rowHeight * 2)
      return stacked
        ? { label: '', fixed: true, width: squareCoverWidth, cellClass: 'h-full' }
        : { min: croppedCoverMin }
    }
    case 'title':
      return stacked ? { label: 'Title / Artist', headingStartsOver: 'art' } : {}
    default:
      return {}
  }
}

export type ColumnPrefs = {
  widths: Record<string, number>
  /** The `fr` columns the user has given a width of their own. */
  sized: string[]
  hidden: string[]
  order: string[]
}

export function defaultOrder(columns: Column[], shownByDefault: string[]): string[] {
  const order = shownByDefault.filter((id) => columns.some((column) => column.id === id))
  for (const column of columns) if (!order.includes(column.id)) order.push(column.id)
  return order
}

export function defaultHidden(columns: Column[], shownByDefault: string[]): string[] {
  return columns.map((column) => column.id).filter((id) => !shownByDefault.includes(id))
}

export function defaultColumnPrefs(columns: Column[], shownByDefault: string[]): ColumnPrefs {
  return {
    widths: Object.fromEntries(columns.map((column) => [column.id, column.width])),
    sized: [],
    hidden: defaultHidden(columns, shownByDefault),
    order: defaultOrder(columns, shownByDefault)
  }
}

function placeAfter(ids: string[], id: string, after: string): string[] {
  if (!ids.includes(id)) return ids
  const next = ids.filter((item) => item !== id)
  const at = next.indexOf(after)
  next.splice(at + 1, 0, id)
  return next
}

export function readColumnPrefs(raw: string | null, columns: Column[], shownByDefault: string[]): ColumnPrefs {
  const defaults = defaultColumnPrefs(columns, shownByDefault)
  const { widths } = defaults
  let { sized, hidden, order } = defaults
  try {
    if (raw) {
      const prefs = JSON.parse(raw) as {
        layout?: unknown
        widths?: Record<string, unknown>
        sized?: unknown
        hidden?: unknown
        order?: unknown
      }
      const savedLayout = prefs.layout === 2 || prefs.layout === COLUMN_LAYOUT_VERSION
      if (prefs.widths && typeof prefs.widths === 'object') {
        for (const column of columns) {
          const width = prefs.widths[column.id]
          if (typeof width === 'number' && Number.isFinite(width)) {
            widths[column.id] = clampWidth(column, width)
          }
        }
      }
      if (Array.isArray(prefs.sized)) {
        sized = prefs.sized.filter(
          (id): id is string => typeof id === 'string' && columns.some((column) => column.id === id && column.fr)
        )
      }
      if (savedLayout && Array.isArray(prefs.hidden)) {
        hidden = prefs.hidden.filter((id): id is string => typeof id === 'string' && widths[id] !== undefined)
        if (hidden.length >= columns.length) hidden = []
      }
      if (savedLayout && Array.isArray(prefs.order)) {
        const seen: Record<string, true> = {}
        const next: string[] = []
        for (const id of prefs.order) {
          if (typeof id === 'string' && widths[id] !== undefined && !seen[id]) {
            next.push(id)
            seen[id] = true
          }
        }
        for (const id of order) if (!seen[id]) next.push(id)
        order = prefs.layout === COLUMN_LAYOUT_VERSION ? next : placeAfter(next, 'compat', 'index')
      }
    }
  } catch {
    return { widths, sized, hidden, order }
  }
  return { widths, sized, hidden, order }
}

function clampWidth(column: Column, width: number): number {
  return Math.min(column.max, Math.max(column.min, Math.round(width)))
}

export function orderColumns<C extends Column>(columns: C[], order: string[]): C[] {
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...columns].sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
}

export function stretches(column: Column, { sized }: ColumnPrefs): boolean {
  return !!column.fr && !sized.includes(column.id)
}

export function columnWidth(column: Column, { widths }: ColumnPrefs): number {
  if (column.fixed) return column.width
  return Math.max(widths[column.id] ?? column.width, column.min, column.minShown ?? 0)
}

export function gridTemplate(columns: Column[], prefs: ColumnPrefs): string {
  return columns
    .map((column) =>
      stretches(column, prefs) ? `minmax(${column.width}px, ${column.fr}fr)` : `${columnWidth(column, prefs)}px`
    )
    .join(' ')
}

export function gridMinWidth(columns: Column[], prefs: ColumnPrefs): number {
  return columns.reduce(
    (sum, column) => sum + (stretches(column, prefs) ? column.width : columnWidth(column, prefs)),
    0
  )
}

export function headingOffset(columns: Column[], index: number, prefs: ColumnPrefs): number {
  const before = columns[index - 1]
  return before && before.id === columns[index].headingStartsOver ? -columnWidth(before, prefs) : 0
}

export function resizeColumn(prefs: ColumnPrefs, column: Column, width: number): ColumnPrefs {
  return {
    ...prefs,
    widths: { ...prefs.widths, [column.id]: clampWidth(column, width) },
    sized: stretches(column, prefs) ? [...prefs.sized, column.id] : prefs.sized
  }
}

export function letStretch(prefs: ColumnPrefs, column: Column): ColumnPrefs {
  return { ...prefs, sized: prefs.sized.filter((id) => id !== column.id) }
}

export function resetColumnWidth(prefs: ColumnPrefs, column: Column): ColumnPrefs {
  return { ...letStretch(prefs, column), widths: { ...prefs.widths, [column.id]: column.width } }
}

/** Hides or shows a column. The last one shown can't be hidden. */
export function toggleColumn(prefs: ColumnPrefs, id: string, shownCount: number): ColumnPrefs {
  if (prefs.hidden.includes(id)) return { ...prefs, hidden: prefs.hidden.filter((item) => item !== id) }
  return shownCount > 1 ? { ...prefs, hidden: [...prefs.hidden, id] } : prefs
}

/** Moves a column to a gap between the shown columns, where gap 0 is before the first. */
export function moveColumn(prefs: ColumnPrefs, id: string, gap: number, shown: string[]): ColumnPrefs {
  const from = shown.indexOf(id)
  if (from < 0 || gap === from || gap === from + 1) return prefs
  const order = prefs.order.filter((item) => item !== id)
  const at = gap < shown.length ? order.indexOf(shown[gap]) : -1
  order.splice(at < 0 ? order.length : at, 0, id)
  return { ...prefs, order }
}
