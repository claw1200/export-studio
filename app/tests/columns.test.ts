import { register } from 'node:module'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

register(new URL('./resolve-ts.mjs', import.meta.url).href)

const {
  COLUMNS,
  SHOWN_BY_DEFAULT,
  columnWidth,
  defaultColumnPrefs,
  defaultHidden,
  defaultOrder,
  gridMinWidth,
  gridTemplate,
  headingOffset,
  letStretch,
  minColumnWidth,
  moveColumn,
  orderColumns,
  readColumnPrefs,
  resetColumnWidth,
  resizeColumn,
  toggleColumn,
  trackColumns
} = await import('../src/renderer/src/lib/browserColumns.ts')

const readTrackPrefs = (raw: string | null): ReturnType<typeof readColumnPrefs> =>
  readColumnPrefs(raw, COLUMNS, SHOWN_BY_DEFAULT)

describe('readColumnPrefs', () => {
  it('uses the default order and hidden columns when nothing is stored', () => {
    const prefs = readTrackPrefs(null)
    assert.deepEqual(prefs.order, defaultOrder(COLUMNS, SHOWN_BY_DEFAULT))
    assert.deepEqual(prefs.hidden, defaultHidden(COLUMNS, SHOWN_BY_DEFAULT))
    assert.equal(prefs.order[0], 'index')
    assert.equal(prefs.order[1], 'compat')
  })

  it('places hardware after the index when a layout-2 order is loaded', () => {
    const prefs = readTrackPrefs(
      JSON.stringify({
        layout: 2,
        order: ['title', 'artist', 'index', 'bpm', 'compat'],
        hidden: ['album'],
        widths: { title: 99999 }
      })
    )
    assert.equal(prefs.order[prefs.order.indexOf('index') + 1], 'compat')
    assert.equal(prefs.widths.title, COLUMNS.find((column) => column.id === 'title').max)
    assert.deepEqual(prefs.hidden, ['album'])
  })

  it('keeps a layout-3 order, including hardware away from the index', () => {
    const prefs = readTrackPrefs(
      JSON.stringify({
        layout: 3,
        order: ['title', 'compat', 'index'],
        hidden: ['album']
      })
    )
    assert.deepEqual(prefs.order.slice(0, 3), ['title', 'compat', 'index'])
    assert.ok(prefs.order.includes('artist'))
    assert.deepEqual(prefs.hidden, ['album'])
  })

  it('ignores a broken value and an older layout’s order', () => {
    assert.deepEqual(readTrackPrefs('{').order, defaultOrder(COLUMNS, SHOWN_BY_DEFAULT))
    const older = readTrackPrefs(
      JSON.stringify({ layout: 1, order: ['title'], hidden: ['title'], widths: { bpm: 80 } })
    )
    assert.deepEqual(older.order, defaultOrder(COLUMNS, SHOWN_BY_DEFAULT))
    assert.deepEqual(older.hidden, defaultHidden(COLUMNS, SHOWN_BY_DEFAULT))
    assert.equal(older.widths.bpm, 80)
  })
})

describe('minColumnWidth', () => {
  const byId = (id: string): (typeof COLUMNS)[number] => COLUMNS.find((column) => column.id === id)!

  it('lets icon columns shrink below their heading', () => {
    assert.ok(minColumnWidth(byId('compat'), 12.5) < 40)
    assert.ok(minColumnWidth(byId('cue'), 12.5) < 52)
    assert.ok(minColumnWidth(byId('art'), 12.5) < 76)
    assert.ok(minColumnWidth(byId('color'), 12.5) < 72)
  })

  it('grows with the row text so content is never clipped', () => {
    const compat = byId('compat')
    assert.ok(minColumnWidth(compat, 22) > minColumnWidth(compat, 10))
    assert.ok(minColumnWidth(compat, 22) >= Math.ceil(0.8 * 22) + 16)
  })

  it('stays within the column limits', () => {
    for (const column of COLUMNS) {
      for (const size of [10, 12.5, 22]) {
        const min = minColumnWidth(column, size)
        assert.ok(min >= column.min && min <= column.max, column.id)
      }
    }
  })
})

describe('column layout', () => {
  const index = { id: 'index', name: '#', label: '#', width: 40, min: 36, max: 72 }
  const title = { id: 'title', name: 'Title', label: 'Title', width: 200, min: 100, max: 600, fr: 2 }
  const artist = { id: 'artist', name: 'Artist', label: 'Artist', width: 150, min: 80, max: 480, fr: 1 }
  const columns = [index, title, artist]
  const ids = columns.map((column) => column.id)
  const defaults = defaultColumnPrefs(columns, ids)

  it('reads another column list without adding track columns', () => {
    const prefs = readColumnPrefs(JSON.stringify({ layout: 2, order: ['artist', 'bpm'] }), columns, ids)
    assert.deepEqual(prefs.order, ['artist', 'index', 'title'])
    assert.deepEqual(prefs.hidden, [])
    assert.deepEqual(prefs.widths, { index: 40, title: 200, artist: 150 })
  })

  it('lets fr columns stretch until they are sized', () => {
    assert.equal(gridTemplate(columns, defaults), '40px minmax(200px, 2fr) minmax(150px, 1fr)')
    assert.equal(gridMinWidth(columns, defaults), 390)

    const sized = resizeColumn(defaults, title, 320.4)
    assert.equal(gridTemplate(columns, sized), '40px 320px minmax(150px, 1fr)')
    assert.equal(gridMinWidth(columns, sized), 510)
    assert.deepEqual(resizeColumn(sized, title, 330).sized, ['title'])
    assert.equal(gridTemplate(columns, letStretch(sized, title)), gridTemplate(columns, defaults))
    assert.deepEqual(resetColumnWidth(sized, title), defaults)
  })

  it('keeps resized columns inside their limits', () => {
    assert.equal(resizeColumn(defaults, index, 5).widths.index, 36)
    assert.equal(resizeColumn(defaults, index, 500).widths.index, 72)
    assert.deepEqual(resizeColumn(defaults, index, 50).sized, [])
  })

  it('draws fixed and minimum widths without changing the stored one', () => {
    const prefs = resizeColumn(defaults, index, 60)
    assert.equal(columnWidth(index, prefs), 60)
    assert.equal(columnWidth({ ...index, fixed: true }, prefs), 40)
    assert.equal(columnWidth({ ...index, minShown: 72 }, prefs), 72)
    assert.equal(columnWidth({ ...index, min: 64 }, prefs), 64)
  })

  it('moves a column to a gap between the shown ones', () => {
    assert.deepEqual(moveColumn(defaults, 'artist', 0, ids).order, ['artist', 'index', 'title'])
    assert.deepEqual(moveColumn(defaults, 'index', 3, ids).order, ['title', 'artist', 'index'])
    assert.deepEqual(moveColumn(defaults, 'index', 2, ids).order, ['title', 'index', 'artist'])
    assert.equal(moveColumn(defaults, 'title', 1, ids), defaults)
    assert.equal(moveColumn(defaults, 'title', 2, ids), defaults)
  })

  it('moves past a hidden column by the shown neighbour', () => {
    assert.deepEqual(moveColumn(defaults, 'artist', 0, ['index', 'artist']).order, ['artist', 'index', 'title'])
    assert.deepEqual(moveColumn(defaults, 'index', 2, ['index', 'title']).order, ['title', 'artist', 'index'])
  })

  it('lists columns in the stored order', () => {
    const ordered = orderColumns(columns, ['artist', 'index', 'title'])
    assert.deepEqual(ordered, [artist, index, title])
  })

  it('toggles columns but never hides the last one shown', () => {
    const hidden = toggleColumn(defaults, 'title', 3)
    assert.deepEqual(hidden.hidden, ['title'])
    assert.deepEqual(toggleColumn(hidden, 'title', 2), defaults)
    assert.deepEqual(toggleColumn(hidden, 'index', 1), hidden)
  })
})

describe('trackColumns', () => {
  const standard = { alternativeStyle: false, groupedByDuplicate: false, numbered: true, rowHeight: 32, fontSize: 12.5 }
  const stacked = { ...standard, alternativeStyle: true, rowHeight: 48 }
  const prefs = defaultColumnPrefs(COLUMNS, SHOWN_BY_DEFAULT)
  type Columns = ReturnType<typeof trackColumns>
  const byId = (columns: Columns, id: string): Columns[number] => columns.find((column) => column.id === id)!

  it('crops covers to a strip at least twice the row height', () => {
    assert.equal(byId(trackColumns(standard), 'art').min, 64)
    assert.equal(byId(trackColumns({ ...standard, rowHeight: 56 }), 'art').min, 112)
  })

  it('merges the artist and a square cover into the title when stacked', () => {
    const columns = trackColumns(stacked)
    assert.equal(byId(columns, 'artist'), undefined)
    assert.equal(byId(columns, 'title').label, 'Title / Artist')
    assert.equal(byId(columns, 'art').label, '')
    assert.equal(columnWidth(byId(columns, 'art'), prefs), 64)
  })

  it('starts the stacked title heading over a cover directly before it', () => {
    const columns = trackColumns(stacked)
    const [art, title, bpm] = ['art', 'title', 'bpm'].map((id) => byId(columns, id))
    assert.equal(headingOffset([art, title, bpm], 1, prefs), -64)
    assert.equal(headingOffset([art, title, bpm], 2, prefs), 0)
    assert.equal(headingOffset([art, bpm, title], 2, prefs), 0)
    assert.equal(headingOffset([title, art], 0, prefs), 0)
  })

  it('widens the index for duplicate groups and only sorts by it when numbered', () => {
    const grouped = byId(trackColumns({ ...standard, groupedByDuplicate: true }), 'index')
    assert.equal(grouped.label, 'Group')
    assert.equal(columnWidth(grouped, prefs), 72)
    assert.equal(grouped.sort, 'position')
    assert.equal(byId(trackColumns({ ...standard, numbered: false }), 'index').sort, undefined)
  })

  it('raises minimum widths with the row text', () => {
    const compat = byId(trackColumns({ ...standard, fontSize: 22 }), 'compat')
    assert.equal(compat.min, minColumnWidth(byId(COLUMNS, 'compat'), 22))
  })
})
