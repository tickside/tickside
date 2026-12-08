import { describe, expect, it } from 'vitest'

import {
  addItem,
  canDeleteGroup,
  createGroup,
  deleteGroup,
  insertItem,
  MAX_GROUP_NAME_LENGTH,
  MAX_GROUPS,
  MAX_ITEMS_PER_GROUP,
  moveGroup,
  moveItem,
  pinItem,
  removeItem,
  renameGroup,
  restoreGroup,
  transferItem,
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
