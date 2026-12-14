import { describe, expect, it } from 'vitest'

import {
  addItem,
  addItems,
  canDeleteGroup,
  createGroup,
  deleteGroup,
  insertItem,
  MAX_GROUP_NAME_LENGTH,
  MAX_GROUPS,
  MAX_ITEMS_PER_GROUP,
  moveGroup,
  moveItem,
  moveItemsBefore,
  moveItemsToBottom,
  moveItemsToTop,
  pinItem,
  removeItem,
  removeItems,
  renameGroup,
  reorderItems,
  restoreGroup,
  returnTransferredItems,
  transferItem,
  transferItems,
  type WatchlistGroup,
} from './watchlist'

const group = (items: WatchlistGroup['items'] = []): WatchlistGroup => ({
  id: 'g',
  name: '自選',
  items,
})

describe('addItem / removeItem', () => {
  it('appends new ids and ignores duplicates', () => {
    const g = addItem(addItem(group(), 'tse:2330'), 'us:AAPL')
    expect(g.items).toEqual(['tse:2330', 'us:AAPL'])
    expect(addItem(g, 'tse:2330')).toBe(g)
  })

  it('refuses to grow past the per-group cap', () => {
    const full = group(
      Array.from({ length: MAX_ITEMS_PER_GROUP }, (_, i) => `tse:${1000 + i}` as const),
    )
    expect(() => addItem(full, 'tse:9999')).toThrow(`最多 ${MAX_ITEMS_PER_GROUP} 檔`)
  })

  it('removes an id and returns the same object when absent', () => {
    const g = group(['tse:2330', 'us:AAPL'])
    expect(removeItem(g, 'tse:2330').items).toEqual(['us:AAPL'])
    expect(removeItem(g, 'otc:6488')).toBe(g)
  })
})

describe('moveItem', () => {
  const g = group(['tse:1101', 'tse:2330', 'us:AAPL', 'fut:WTX&'])

  it('moves forward and backward', () => {
    expect(moveItem(g, 0, 2).items).toEqual(['tse:2330', 'us:AAPL', 'tse:1101', 'fut:WTX&'])
    expect(moveItem(g, 3, 0).items).toEqual(['fut:WTX&', 'tse:1101', 'tse:2330', 'us:AAPL'])
  })

  it('ignores out-of-range indices instead of corrupting the list', () => {
    expect(moveItem(g, 0, 4)).toBe(g)
    expect(moveItem(g, -1, 1)).toBe(g)
  })
})

describe('insertItem', () => {
  const g = group(['tse:1101', 'tse:2330', 'us:AAPL'])

  it('puts a new id in front of the item it lands on, or at the end', () => {
    expect(insertItem(g, 'fut:WTX&', 0).items).toEqual([
      'fut:WTX&',
      'tse:1101',
      'tse:2330',
      'us:AAPL',
    ])
    expect(insertItem(g, 'fut:WTX&', 2).items).toEqual([
      'tse:1101',
      'tse:2330',
      'fut:WTX&',
      'us:AAPL',
    ])
    expect(insertItem(g, 'fut:WTX&', 3).items).toEqual([
      'tse:1101',
      'tse:2330',
      'us:AAPL',
      'fut:WTX&',
    ])
    expect(insertItem(group(), 'fut:WTX&', 0).items).toEqual(['fut:WTX&'])
  })

  it('moves an id already in the group instead of duplicating it', () => {
    expect(insertItem(g, 'us:AAPL', 0).items).toEqual(['us:AAPL', 'tse:1101', 'tse:2330'])
    expect(insertItem(g, 'tse:1101', 3).items).toEqual(['tse:2330', 'us:AAPL', 'tse:1101'])
    expect(insertItem(g, 'tse:2330', 1)).toBe(g)
  })

  it('enforces the group size limit for new ids', () => {
    const full = group(
      Array.from({ length: MAX_ITEMS_PER_GROUP }, (_, i) => `tse:${1000 + i}` as const),
    )
    expect(() => insertItem(full, 'tse:9999', 0)).toThrow(/最多/)
  })
})

describe('group management', () => {
  it('trims and caps names by character, not UTF-16 unit', () => {
    const long = '半導體'.repeat(10)
    expect(renameGroup(group(), `  ${long}  `).name).toHaveLength(MAX_GROUP_NAME_LENGTH)
    const emoji = '👨‍👩‍👧'.repeat(MAX_GROUP_NAME_LENGTH + 1)
    expect(renameGroup(group(), emoji).name).toBe('👨‍👩‍👧'.repeat(MAX_GROUP_NAME_LENGTH))
    expect(() => renameGroup(group(), '   ')).toThrow('群組名稱不可空白')
  })

  it('creates empty groups up to the cap', () => {
    expect(createGroup([], '美股', () => 'new')).toEqual({ id: 'new', name: '美股', items: [] })
    const many = Array.from({ length: MAX_GROUPS }, (_, i) => ({ ...group(), id: `g${i}` }))
    expect(() => createGroup(many, '再一個', () => 'x')).toThrow(`最多 ${MAX_GROUPS} 個群組`)
  })

  it('keeps at least one group', () => {
    expect(canDeleteGroup([group()])).toBe(false)
    expect(canDeleteGroup([group(), { ...group(), id: 'h' }])).toBe(true)
  })
})

describe('pinItem', () => {
  it('moves an item to the top and leaves the rest in order', () => {
    expect(pinItem(group(['tse:1', 'tse:2', 'tse:3']), 'tse:3').items).toEqual([
      'tse:3',
      'tse:1',
      'tse:2',
    ])
    const top = group(['tse:1', 'tse:2'])
    expect(pinItem(top, 'tse:1')).toBe(top)
  })
})

const groups = (): WatchlistGroup[] => [
  { id: 'a', name: 'A', items: ['tse:1', 'tse:2'] },
  { id: 'b', name: 'B', items: ['tse:9'] },
]

describe('transferItem', () => {
  it('copies without touching the source', () => {
    const next = transferItem(groups(), 'tse:1', 'a', 'b', { move: false })
    expect(next[0]!.items).toEqual(['tse:1', 'tse:2'])
    expect(next[1]!.items).toEqual(['tse:9', 'tse:1'])
  })

  it('moves: removed from the source, appended to the target', () => {
    const next = transferItem(groups(), 'tse:1', 'a', 'b', { move: true })
    expect(next[0]!.items).toEqual(['tse:2'])
    expect(next[1]!.items).toEqual(['tse:9', 'tse:1'])
  })

  it('moving into a group that already has it just removes it from the source', () => {
    const start = groups()
    start[1]!.items = ['tse:1']
    const next = transferItem(start, 'tse:1', 'a', 'b', { move: true })
    expect(next[0]!.items).toEqual(['tse:2'])
    expect(next[1]!.items).toEqual(['tse:1'])
  })

  it('fails as a whole when the target is full', () => {
    const start = groups()
    start[1]!.items = Array.from(
      { length: MAX_ITEMS_PER_GROUP },
      (_, i) => `tse:${1000 + i}` as const,
    )
    expect(() => transferItem(start, 'tse:1', 'a', 'b', { move: true })).toThrow(/最多/)
  })
})

const groupList = (): WatchlistGroup[] => [
  { id: 'a', name: 'A', items: ['tse:1'] },
  { id: 'b', name: 'B', items: [] },
  { id: 'c', name: 'C', items: [] },
]
const ids = (list: readonly WatchlistGroup[]) => list.map((g) => g.id)

describe('group list operations', () => {
  it('deletes a group and restores it at the same position', () => {
    const { groups: rest, removed } = deleteGroup(groupList(), 'b')
    expect(ids(rest)).toEqual(['a', 'c'])
    expect(removed).toEqual({ group: { id: 'b', name: 'B', items: [] }, index: 1 })
    expect(ids(restoreGroup(rest, removed))).toEqual(['a', 'b', 'c'])
    // Restoring twice does not duplicate it.
    expect(ids(restoreGroup(restoreGroup(rest, removed), removed))).toEqual(['a', 'b', 'c'])
  })

  it('restores at the end when the list got shorter meanwhile', () => {
    const { removed } = deleteGroup(groupList(), 'c')
    expect(ids(restoreGroup([groupList()[0]!], removed))).toEqual(['a', 'c'])
  })

  it('never deletes the last group', () => {
    expect(() => deleteGroup([groupList()[0]!], 'a')).toThrow('至少要保留一個群組')
  })

  it('reorders groups', () => {
    expect(ids(moveGroup(groupList(), 0, 2))).toEqual(['b', 'c', 'a'])
    expect(ids(moveGroup(groupList(), 2, 0))).toEqual(['c', 'a', 'b'])
    expect(ids(moveGroup(groupList(), 0, 5))).toEqual(['a', 'b', 'c'])
  })
})

const abcde = () => group(['tse:1101', 'tse:1102', 'tse:1103', 'tse:1104', 'tse:1105'])

describe('batch operations', () => {
  it('addItems appends only new ids, once, in the given order', () => {
    const g = addItems(group(['tse:2330']), ['us:AAPL', 'tse:2330', 'tse:0050', 'us:AAPL'])
    expect(g.items).toEqual(['tse:2330', 'us:AAPL', 'tse:0050'])
  })

  it('addItems adds nothing when the new ids do not all fit, and says how many fit', () => {
    const almost = group(
      Array.from({ length: MAX_ITEMS_PER_GROUP - 2 }, (_, i) => `tse:${1000 + i}` as const),
    )
    expect(() => addItems(almost, ['tse:9001', 'tse:9002', 'tse:9003'])).toThrow('只剩 2 個空位')
    // Ids already in the group do not count against the room.
    expect(addItems(almost, ['tse:1000', 'tse:9001', 'tse:9002']).items).toHaveLength(
      MAX_ITEMS_PER_GROUP,
    )
  })

  it('removeItems drops every listed id and leaves the rest in order', () => {
    expect(removeItems(abcde(), ['tse:1104', 'tse:1101', 'tse:9999']).items).toEqual([
      'tse:1102',
      'tse:1103',
      'tse:1105',
    ])
  })

  it('moveItemsBefore moves a scattered selection as one block in its original order', () => {
    // Selection given out of order: the block still follows the list order (1102 before 1105).
    const g = moveItemsBefore(abcde(), ['tse:1105', 'tse:1102'], 'tse:1104')
    expect(g.items).toEqual(['tse:1101', 'tse:1103', 'tse:1102', 'tse:1105', 'tse:1104'])
  })

  it('moveItemsBefore an item that is itself selected lands before the next unselected one', () => {
    const g = moveItemsBefore(abcde(), ['tse:1103', 'tse:1105'], 'tse:1103')
    expect(g.items).toEqual(['tse:1101', 'tse:1102', 'tse:1103', 'tse:1105', 'tse:1104'])
  })

  it('moves to the top even when the first item is part of the selection', () => {
    const g = moveItemsToTop(abcde(), ['tse:1101', 'tse:1104'])
    expect(g.items).toEqual(['tse:1101', 'tse:1104', 'tse:1102', 'tse:1103', 'tse:1105'])
    expect(moveItemsToBottom(abcde(), ['tse:1101', 'tse:1103']).items).toEqual([
      'tse:1102',
      'tse:1104',
      'tse:1105',
      'tse:1101',
      'tse:1103',
    ])
  })

  it('returns the same group when nothing moves', () => {
    const g = abcde()
    expect(moveItemsToTop(g, ['tse:1101', 'tse:1102'])).toBe(g)
    expect(moveItemsBefore(g, ['tse:9999'], 'tse:1101')).toBe(g)
  })

  it('reorderItems keeps items the order no longer mentions and skips ones that left', () => {
    // 1105 was added (e.g. synced) after the order was computed; 9999 was removed meanwhile.
    const g = reorderItems(abcde(), ['tse:1104', 'tse:9999', 'tse:1101', 'tse:1103', 'tse:1102'])
    expect(g.items).toEqual(['tse:1104', 'tse:1101', 'tse:1103', 'tse:1102', 'tse:1105'])
  })

  it('transferItems moves many ids in one update, or none when the target is too full', () => {
    const from = { id: 'a', name: 'A', items: ['tse:2330', 'tse:2317', 'tse:0050'] as const }
    const to = { id: 'b', name: 'B', items: ['tse:2317'] as const }
    const pair = [
      { ...from, items: [...from.items] },
      { ...to, items: [...to.items] },
    ] as WatchlistGroup[]
    const moved = transferItems(pair, ['tse:2330', 'tse:2317'], 'a', 'b', { move: true })
    expect(moved.map((g) => g.items)).toEqual([['tse:0050'], ['tse:2317', 'tse:2330']])

    const full: WatchlistGroup = {
      id: 'b',
      name: 'B',
      items: Array.from({ length: MAX_ITEMS_PER_GROUP }, (_, i) => `tse:${1000 + i}` as const),
    }
    expect(() => transferItems([pair[0]!, full], ['tse:2330'], 'a', 'b', { move: true })).toThrow(
      '已滿',
    )
  })
})

describe('moveItemsBefore with a missing anchor', () => {
  it('leaves the group as it is instead of moving the block to the end', () => {
    const g = abcde()
    expect(moveItemsBefore(g, ['tse:1101'], 'tse:9999')).toBe(g)
  })
})

const afterMove = (): WatchlistGroup[] => [
  { id: 'a', name: 'A', items: ['tse:2317'] },
  { id: 'b', name: 'B', items: ['tse:2454', 'tse:2330'] },
]

describe('returnTransferredItems', () => {
  const transfer = {
    ids: ['tse:2330', 'tse:2454'] as const,
    added: ['tse:2330'] as const,
    fromId: 'a',
    toId: 'b',
    sourceOrder: ['tse:2330', 'tse:2317', 'tse:2454'] as const,
  }

  it('takes back only what the move added and restores the source order, in one update', () => {
    const next = returnTransferredItems(afterMove(), transfer)
    expect(next.map((g) => g.items)).toEqual([['tse:2330', 'tse:2317', 'tse:2454'], ['tse:2454']])
  })

  it('throws without changing anything when the source has no room', () => {
    const full = afterMove()
    full[0]!.items = Array.from(
      { length: MAX_ITEMS_PER_GROUP - 1 },
      (_, i) => `tse:${1000 + i}` as const,
    )
    expect(() => returnTransferredItems(full, transfer)).toThrow('只剩 1 個空位')
  })
})
