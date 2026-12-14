import { describe, expect, it } from 'vitest'

import {
  resolveCodeList,
  STATIC_ENTRIES,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import {
  codesText,
  EDGE_ZONE,
  edgeScrollSpeed,
  exactUsMatch,
  extendTo,
  focusAfterRemoval,
  importPreview,
  itemLabel,
  NO_SELECTION,
  nudge,
  pruneSelection,
  selectAll,
  selectedInOrder,
  selectRange,
  sortedOrder,
  targetsOf,
  toggleOne,
  usCandidates,
  type UsLookup,
} from './group-items'

const A: InstrumentId = 'tse:2330'
const B: InstrumentId = 'tse:2317'
const C: InstrumentId = 'otc:6488'
const D: InstrumentId = 'fut:WTX&'
const E: InstrumentId = 'us:NVDA'
const F: InstrumentId = 'tse:0050'
const ITEMS = [A, B, C, D, E, F]

const ids = (selection: { ids: ReadonlySet<InstrumentId> }) =>
  selectedInOrder({ ids: selection.ids, anchor: null }, ITEMS)

describe('selection', () => {
  it('Shift-click selects from the last clicked row to the clicked one, either direction', () => {
    const one = toggleOne(NO_SELECTION, B)
    expect(ids(selectRange(one, ITEMS, E))).toEqual([B, C, D, E])
    expect(ids(selectRange(toggleOne(NO_SELECTION, E), ITEMS, B))).toEqual([B, C, D, E])
  })

  it('keeps what was selected outside the range, and the range moves the anchor', () => {
    const picked = toggleOne(toggleOne(NO_SELECTION, F), A)
    const ranged = selectRange(picked, ITEMS, C)
    expect(ids(ranged)).toEqual([A, B, C, F])
    // The next Shift-click starts from C, not A.
    expect(ids(selectRange(ranged, ITEMS, E))).toEqual([A, B, C, D, E, F])
  })

  it('Shift-click on a selected row clears the range instead', () => {
    const all = selectAll(ITEMS)
    const anchored = toggleOne(toggleOne(all, B), B) // anchor at B, B still selected
    expect(ids(selectRange(anchored, ITEMS, D))).toEqual([A, E, F])
  })

  it('without an anchor still in the group, Shift-click is a plain toggle', () => {
    const stale = { ids: new Set<InstrumentId>(), anchor: 'tse:9999' as InstrumentId }
    expect(ids(selectRange(stale, ITEMS, C))).toEqual([C])
  })

  it('Shift+arrow adds both the row left and the row reached', () => {
    const extended = extendTo(NO_SELECTION, B, C)
    expect(ids(extended)).toEqual([B, C])
    expect(extended.anchor).toBe(B)
    expect(ids(extendTo(extended, C, D))).toEqual([B, C, D])
  })

  it('prunes ids that left the group, and keeps the same object when nothing left', () => {
    const selection = toggleOne(toggleOne(NO_SELECTION, A), C)
    expect(pruneSelection(selection, ITEMS)).toBe(selection)
    const pruned = pruneSelection(selection, [A, B])
    expect([...pruned.ids]).toEqual([A])
    expect(pruned.anchor).toBeNull()
  })

  it('acts on the whole selection, in group order, only from a selected row', () => {
    const selection = toggleOne(toggleOne(NO_SELECTION, E), B)
    expect(targetsOf(selection, ITEMS, E)).toEqual([B, E])
    expect(targetsOf(selection, ITEMS, C)).toEqual([C])
  })
})

describe('nudge', () => {
  it('moves one row a step, and not past either end', () => {
    expect(nudge(ITEMS, new Set([C]), -1)).toEqual([A, C, B, D, E, F])
    expect(nudge(ITEMS, new Set([C]), 1)).toEqual([A, B, D, C, E, F])
    expect(nudge(ITEMS, new Set([A]), -1)).toEqual(ITEMS)
    expect(nudge(ITEMS, new Set([F]), 1)).toEqual(ITEMS)
  })

  it('moves separate rows each one step, keeping the gap between them', () => {
    expect(nudge(ITEMS, new Set([B, E]), -1)).toEqual([B, A, C, E, D, F])
    expect(nudge(ITEMS, new Set([B, E]), 1)).toEqual([A, C, B, D, F, E])
  })

  it('moves a block as one, and a block at the edge stays while the others move', () => {
    expect(nudge(ITEMS, new Set([C, D]), -1)).toEqual([A, C, D, B, E, F])
    expect(nudge(ITEMS, new Set([A, B, E]), -1)).toEqual([A, B, C, E, D, F])
    expect(nudge(ITEMS, new Set([E, F, B]), 1)).toEqual([A, C, B, D, E, F])
  })
})

describe('sortedOrder', () => {
  const names: Record<string, string> = {
    [A]: '台積電',
    [B]: '鴻海',
    [C]: '全球晶',
    [D]: '台指期',
    [F]: '元大台灣50',
  }
  const nameOf = (id: InstrumentId) => names[id] ?? ''

  it('by code compares numbers as numbers, letters after digits', () => {
    expect(sortedOrder(['tse:2330', 'tse:910', 'tse:00631L', 'us:AAPL'], 'code', nameOf)).toEqual([
      'tse:00631L',
      'tse:910',
      'tse:2330',
      'us:AAPL',
    ])
  })

  it('by market groups 上市, 上櫃, 期貨, 美股 and keeps the hand-made order inside each', () => {
    const mixed: InstrumentId[] = [E, C, B, D, A]
    expect(sortedOrder(mixed, 'market', nameOf)).toEqual([B, A, C, D, E])
  })

  it('by name in stroke order, with an unknown name placed by its code', () => {
    // 元 4, 台 5 (指 9 before 積 16), 全 6, 鴻 17 strokes; NVDA has no name and sorts as "NVDA".
    expect(sortedOrder(ITEMS, 'name', nameOf)).toEqual([F, D, A, C, B, E])
  })
})

describe('focusAfterRemoval', () => {
  it('goes to the next remaining row after the focused one', () => {
    expect(focusAfterRemoval(ITEMS, new Set([B, C]), B)).toBe(D)
  })
  it('falls back to the row before when the removal reached the end', () => {
    expect(focusAfterRemoval(ITEMS, new Set([E, F]), E)).toBe(D)
  })
  it('is null once nothing is left', () => {
    expect(focusAfterRemoval([A], new Set([A]), A)).toBeNull()
  })
  it('skips removed rows that come after an unremoved focus', () => {
    expect(focusAfterRemoval(ITEMS, new Set([B, D]), A)).toBe(A)
  })
})

describe('labels and text', () => {
  it('names futures and indices like the watchlist, and leaves an unquoted US stock unnamed', () => {
    expect(itemLabel('fut:WTX&')).toEqual({ code: '近月', name: '台指期', market: '期貨' })
    expect(itemLabel('tse:t00')).toEqual({ code: '指數', name: '加權指數', market: '台股' })
    expect(itemLabel('us:NVDA')).toEqual({ code: 'NVDA', name: '', market: '美股' })
    expect(itemLabel('us:NVDA', '輝達')).toEqual({ code: 'NVDA', name: '輝達', market: '美股' })
  })

  it('copies codes that the paste box reads back into the same instruments', () => {
    const group: InstrumentId[] = ['tse:t00', 'fut:WTX&', 'us:^IXIC', 'tse:2330']
    const entries: DirectoryEntry[] = [
      ...STATIC_ENTRIES,
      { id: 'tse:2330', code: '2330', name: '台積電' },
    ]
    const text = codesText(group)
    expect(text).toBe('t00\nWTX&\n^IXIC\n2330')
    expect(resolveCodeList(entries, text).entries.map((entry) => entry.id)).toEqual(group)
  })
})

describe('importPreview', () => {
  const entries: DirectoryEntry[] = [
    { id: 'tse:2330', code: '2330', name: '台積電' },
    { id: 'tse:2317', code: '2317', name: '鴻海' },
    { id: 'tse:0050', code: '0050', name: '元大台灣50' },
  ]
  const nvda: DirectoryEntry = { id: 'us:NVDA', code: 'NVDA', name: 'NVIDIA Corporation' }

  it('splits recognised codes into new and already there, and keeps the rest as unknown', () => {
    const match = resolveCodeList(entries, '2330 2317\n0050 9999')
    const preview = importPreview(match, ['tse:2317'], new Map())
    expect(preview.rows.map((row) => [row.entry.id, row.present])).toEqual([
      ['tse:2330', false],
      ['tse:2317', true],
      ['tse:0050', false],
    ])
    expect(preview.fresh).toEqual(['tse:2330', 'tse:0050'])
    expect(preview.unknown).toEqual(['9999'])
  })

  it('adds exact US matches, waits on pending ones, and says which lookups failed', () => {
    const match = resolveCodeList(entries, 'nvda TSLA ZZZZ AMD 2330')
    expect(usCandidates(match.unknown)).toEqual(['NVDA', 'TSLA', 'ZZZZ', 'AMD'])
    const lookups = new Map<string, UsLookup>([
      ['NVDA', nvda],
      ['TSLA', 'pending'],
      ['ZZZZ', null],
      ['AMD', 'failed'],
    ])
    const preview = importPreview(match, [], lookups)
    expect(preview.fresh).toEqual(['tse:2330', 'us:NVDA'])
    expect(preview.pending).toEqual(['TSLA'])
    expect(preview.unknown).toEqual(['ZZZZ', 'AMD'])
    expect(preview.failed).toEqual(['AMD'])
  })

  it('treats a latin token that was never looked up as unknown, not as waiting', () => {
    const preview = importPreview(resolveCodeList(entries, 'QQQ'), [], new Map())
    expect(preview.pending).toEqual([])
    expect(preview.unknown).toEqual(['QQQ'])
  })

  it('accepts only the result that is exactly the ticker', () => {
    const results: DirectoryEntry[] = [
      { id: 'us:AMDL', code: 'AMDL', name: 'leveraged' },
      { id: 'us:AMD', code: 'AMD', name: 'Advanced Micro Devices' },
    ]
    expect(exactUsMatch('AMD', results)?.id).toBe('us:AMD')
    expect(exactUsMatch('AM', results)).toBeNull()
  })
})

describe('edgeScrollSpeed', () => {
  // The list shows from y = 100 (under the toolbar) to y = 600.
  it('does not scroll away from the edges', () => {
    expect(edgeScrollSpeed(350, 100, 600)).toBe(0)
    expect(edgeScrollSpeed(100 + EDGE_ZONE + 1, 100, 600)).toBe(0)
  })
  it('scrolls up near the top and down near the bottom, faster deeper in', () => {
    const shallow = edgeScrollSpeed(100 + EDGE_ZONE - 4, 100, 600)
    const deep = edgeScrollSpeed(104, 100, 600)
    expect(shallow).toBeLessThan(0)
    expect(deep).toBeLessThan(shallow)
    expect(edgeScrollSpeed(596, 100, 600)).toBe(-deep)
  })
  it('runs at full speed past the edge, over the toolbar or below the panel', () => {
    expect(edgeScrollSpeed(40, 100, 600)).toBe(edgeScrollSpeed(100, 100, 600))
    expect(edgeScrollSpeed(900, 100, 600)).toBe(edgeScrollSpeed(600, 100, 600))
  })
  it('keeps a usable middle in a short list', () => {
    expect(edgeScrollSpeed(150, 100, 200)).toBe(0)
  })
})
