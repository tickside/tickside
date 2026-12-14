import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { MAX_ITEMS_PER_GROUP } from '@/domain/watchlist'
import { useWatchlist } from '@/stores/watchlist'
import { currentToast, dismissToast } from '@/ui/toast/toast'

import {
  addItems,
  moveBefore,
  moveQuietly,
  moveToTop,
  removeItems,
  sortGroup,
  transferItems,
} from './batch-actions'

const watchlist = useWatchlist()
let main = ''
let other = ''

const itemsOf = (id: string) => watchlist.groups.value!.find((group) => group.id === id)!.items
const undo = () => {
  const action = currentToast.value?.action
  expect(action?.label).toBe('復原')
  action!.run()
}

function fill(groupId: string, ids: readonly InstrumentId[]) {
  watchlist.removeMany(itemsOf(groupId), groupId)
  watchlist.addMany(ids, groupId)
}

beforeAll(async () => {
  await watchlist.ready
  main = watchlist.groups.value![0]!.id
  other = watchlist.createGroup('半導體', { activate: false })
})

beforeEach(() => {
  fill(main, ['tse:2330', 'tse:2317', 'tse:2454', 'otc:6488', 'us:NVDA'])
  fill(other, ['tse:2454'])
})
afterEach(dismissToast)

describe('reordering with undo', () => {
  it('moves rows to the top in their own order, and undo puts every row back', () => {
    expect(moveToTop(main, ['otc:6488', 'tse:2317'], '2 檔')).toBe(true)
    expect(itemsOf(main)).toEqual(['tse:2317', 'otc:6488', 'tse:2330', 'tse:2454', 'us:NVDA'])
    expect(currentToast.value?.message).toBe('已把 2 檔移到最上')
    undo()
    expect(itemsOf(main)).toEqual(['tse:2330', 'tse:2317', 'tse:2454', 'otc:6488', 'us:NVDA'])
  })

  it('says nothing when the rows were already there', () => {
    expect(moveToTop(main, ['tse:2330'], '台積電')).toBe(false)
    expect(currentToast.value).toBeNull()
  })

  it('names the row the block landed in front of', () => {
    moveBefore(main, ['us:NVDA'], 'tse:2317', 'NVDA', '鴻海')
    expect(itemsOf(main)).toEqual(['tse:2330', 'us:NVDA', 'tse:2317', 'tse:2454', 'otc:6488'])
    expect(currentToast.value?.message).toBe('已把NVDA移到鴻海前面')
  })

  it('a single dragged row moves without a toast; several offer undo', () => {
    moveQuietly(main, () => watchlist.reorder(['tse:2317', 'tse:2330'], main), ['tse:2317'], '鴻海')
    expect(currentToast.value).toBeNull()
    moveQuietly(
      main,
      () => watchlist.moveManyBefore(['tse:2454', 'us:NVDA'], 'tse:2317', main),
      ['tse:2454', 'us:NVDA'],
      '2 檔',
    )
    expect(itemsOf(main)).toEqual(['tse:2454', 'us:NVDA', 'tse:2317', 'tse:2330', 'otc:6488'])
    undo()
    expect(itemsOf(main)).toEqual(['tse:2317', 'tse:2330', 'tse:2454', 'otc:6488', 'us:NVDA'])
  })

  it('stores a sort as the fixed order, undoable, and says when it was already sorted', () => {
    sortGroup(main, 'code', () => '')
    expect(itemsOf(main)).toEqual(['tse:2317', 'tse:2330', 'tse:2454', 'otc:6488', 'us:NVDA'])
    expect(currentToast.value?.message).toBe('已依代號重新排列「自選」')
    undo()
    expect(itemsOf(main)[0]).toBe('tse:2330')
    sortGroup(main, 'market', () => '')
    sortGroup(main, 'market', () => '')
    expect(currentToast.value?.message).toBe('「自選」已經是依市場排列')
  })
})

describe('removing and transferring with undo', () => {
  it('removes rows and undo puts them back where they were, not at the end', () => {
    removeItems(main, ['tse:2317', 'otc:6488'], '2 檔')
    expect(itemsOf(main)).toEqual(['tse:2330', 'tse:2454', 'us:NVDA'])
    expect(currentToast.value?.message).toBe('已把 2 檔移出「自選」')
    undo()
    expect(itemsOf(main)).toEqual(['tse:2330', 'tse:2317', 'tse:2454', 'otc:6488', 'us:NVDA'])
  })

  it('moves rows to another group; undo restores both groups exactly', () => {
    transferItems(main, other, ['tse:2330', 'tse:2454'], true, '2 檔')
    expect(itemsOf(main)).toEqual(['tse:2317', 'otc:6488', 'us:NVDA'])
    expect(itemsOf(other)).toEqual(['tse:2454', 'tse:2330'])
    expect(currentToast.value?.message).toBe('已把 2 檔移到「半導體」（其中 1 檔原本就在）')
    undo()
    expect(itemsOf(main)).toEqual(['tse:2330', 'tse:2317', 'tse:2454', 'otc:6488', 'us:NVDA'])
    // 2454 was already there before the move: undo must not take it out.
    expect(itemsOf(other)).toEqual(['tse:2454'])
  })

  it('undoing a move changes nothing when the source has filled up meanwhile', () => {
    transferItems(main, other, ['tse:2330', 'tse:2317'], true, '2 檔')
    const pending = currentToast.value!.action!
    // Within the toast's 6 s, the source fills up (synced from another computer, say).
    watchlist.addMany(
      Array.from({ length: MAX_ITEMS_PER_GROUP - 3 }, (_, i): InstrumentId => `tse:${1000 + i}`),
      main,
    )
    const [mainBefore, otherBefore] = [[...itemsOf(main)], [...itemsOf(other)]]
    pending.run()
    expect(currentToast.value?.message).toContain('已滿')
    // Neither group changed: the moved rows are still in the target, not lost from both.
    expect(itemsOf(main)).toEqual(mainBefore)
    expect(itemsOf(other)).toEqual(otherBefore)
    expect(itemsOf(other)).toEqual(['tse:2454', 'tse:2330', 'tse:2317'])
  })

  it('a quiet move retires the undo still showing, so it cannot take that move back', () => {
    removeItems(main, ['tse:2317'], '鴻海')
    expect(currentToast.value?.action).toBeDefined()
    moveQuietly(main, () => watchlist.moveManyToTop(['us:NVDA'], main), ['us:NVDA'], 'NVDA')
    expect(currentToast.value).toBeNull()
    expect(itemsOf(main)).toEqual(['us:NVDA', 'tse:2330', 'tse:2454', 'otc:6488'])
  })

  it('copies rows, leaving the source alone, and says when the target already had them', () => {
    transferItems(main, other, ['tse:2317'], false, '鴻海')
    expect(itemsOf(main)).toHaveLength(5)
    expect(itemsOf(other)).toEqual(['tse:2454', 'tse:2317'])
    undo()
    expect(itemsOf(other)).toEqual(['tse:2454'])
    expect(transferItems(main, other, ['tse:2454'], false, '聯發科')).toBe(false)
    expect(currentToast.value?.message).toBe('「半導體」已經有聯發科')
  })

  it('refuses the whole batch when the target is short of room, changing nothing', () => {
    const many = Array.from(
      { length: MAX_ITEMS_PER_GROUP - 1 },
      (_, i): InstrumentId => `tse:${String(1000 + i)}`,
    )
    fill(other, many)
    expect(transferItems(main, other, ['tse:2330', 'tse:2317'], true, '2 檔')).toBe(false)
    expect(currentToast.value).toMatchObject({ tone: 'warning' })
    expect(currentToast.value?.message).toContain('只剩 1 個空位')
    expect(itemsOf(main)).toHaveLength(5)
    expect(itemsOf(other)).toHaveLength(MAX_ITEMS_PER_GROUP - 1)
  })

  it('adds only the pasted rows not there yet, and undo takes only those out', () => {
    addItems(main, ['tse:2330', 'tse:0050', 'us:AAPL'])
    expect(itemsOf(main).slice(-2)).toEqual(['tse:0050', 'us:AAPL'])
    expect(currentToast.value?.message).toBe('已把 2 檔加入「自選」')
    undo()
    expect(itemsOf(main)).toEqual(['tse:2330', 'tse:2317', 'tse:2454', 'otc:6488', 'us:NVDA'])
  })
})
