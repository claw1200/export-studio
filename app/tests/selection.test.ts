import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  allSelected,
  clickIntent,
  extendedTo,
  NOTHING_SELECTED,
  selectedOnly,
  withToggled
} from '../src/renderer/src/lib/library/selection.ts'

const ORDER = ['a', 'b', 'c', 'd']
const ids = (selection: { ids: ReadonlySet<string> }): string[] => [...selection.ids].sort()

describe('row selection', () => {
  it('extends from the anchor, keeping it for the next extension', () => {
    const fromB = extendedTo(selectedOnly('b'), ORDER, 'd')
    assert.deepEqual(ids(fromB), ['b', 'c', 'd'])
    assert.deepEqual(ids(extendedTo(fromB, ORDER, 'a')), ['a', 'b'])
    assert.equal(fromB.focused, 'd')
  })

  it('selects only the row when there is nothing to extend from', () => {
    assert.deepEqual(extendedTo(NOTHING_SELECTED, ORDER, 'c'), selectedOnly('c'))
  })

  it('toggles rows but never deselects the last one', () => {
    const two = withToggled(selectedOnly('a'), 'c')
    assert.deepEqual(ids(two), ['a', 'c'])
    const back = withToggled(two, 'c')
    assert.deepEqual(ids(back), ['a'])
    assert.equal(back.focused, 'a')
    assert.deepEqual(ids(withToggled(back, 'a')), ['a'])
  })

  it('selects every row, keeping the focus when it is among them', () => {
    const all = allSelected(selectedOnly('c'), ORDER)
    assert.deepEqual(ids(all), ORDER)
    assert.equal(all.focused, 'c')
    assert.equal(allSelected(NOTHING_SELECTED, ORDER).focused, 'a')
  })
})

describe('clickIntent', () => {
  const plain = { shiftKey: false, metaKey: false, ctrlKey: false }

  it('extends with Shift and toggles with the platform key', () => {
    assert.equal(clickIntent({ ...plain, shiftKey: true }, true, false), 'extend')
    assert.equal(clickIntent({ ...plain, metaKey: true }, true, false), 'toggle')
    assert.equal(clickIntent({ ...plain, metaKey: true }, false, false), 'select')
    assert.equal(clickIntent({ ...plain, ctrlKey: true }, false, false), 'toggle')
  })

  it('waits for the release inside a selection of several', () => {
    assert.equal(clickIntent(plain, true, true), 'selectOnRelease')
    assert.equal(clickIntent(plain, true, false), 'select')
  })
})
