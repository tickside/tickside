import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import {
  DEFAULT_TABS,
  DETAIL_KINDS,
  detailKindOf,
  remember,
  resolveLayout,
  TABS,
  zoneHeights,
  type DetailKind,
} from './layout'

const SAMPLES: Record<DetailKind, InstrumentId> = {
  stock: 'tse:2330',
  etf: 'tse:0050',
  taiex: 'tse:t00',
  tpex: 'otc:o00',
  txNear: 'fut:WTX&',
  future: 'fut:WTX@',
  us: 'us:AAPL',
  usIndex: 'us:^SOX',
}

// Available height = page − header 58 − upper tabs 36 − lower tabs 37 − status bar 36 (measured).
const available = (page: number) => page - 58 - 36 - 37 - 36
const ids = (tabs: readonly { id: string }[]) => tabs.map((tab) => tab.id)
const labels = (id: InstrumentId) =>
  resolveLayout(id)
    .subsOf('fundamentals')
    .map((sub) => `${sub.id}:${sub.label}`)

describe('detailKindOf', () => {
  it.each(Object.entries(SAMPLES))('%s ← %s', (kind, id) => {
    expect(detailKindOf(id)).toBe(kind)
  })

  it('treats an OTC stock and an OTC ETF like their TWSE counterparts', () => {
    expect(detailKindOf('otc:6488')).toBe('stock')
    expect(detailKindOf('otc:006201')).toBe('etf')
  })
})

describe('resolveLayout: the tabs of each kind (ADR 0017)', () => {
  it.each([
    [
      'stock',
      ['intraday', 'trades', 'technical', 'fundamentals', 'chips'],
      ['quote', 'book', 'volumeProfile', 'oddLot', 'news', 'alerts'],
    ],
    [
      'etf',
      ['intraday', 'trades', 'technical', 'fundamentals', 'chips'],
      ['quote', 'book', 'volumeProfile', 'oddLot', 'news', 'alerts'],
    ],
    ['taiex', ['intraday', 'technical', 'chips'], ['quote', 'breadth', 'orderFlow', 'alerts']],
    ['tpex', ['intraday', 'technical', 'chips'], ['quote', 'breadth', 'orderFlow', 'alerts']],
    [
      'txNear',
      ['intraday', 'technical', 'chips'],
      ['quote', 'book', 'spread', 'orderFlow', 'alerts'],
    ],
    ['future', ['intraday', 'technical'], ['quote', 'book', 'spread', 'orderFlow', 'alerts']],
    ['us', ['intraday', 'technical', 'fundamentals'], ['quote', 'alerts']],
    ['usIndex', ['intraday', 'technical'], ['quote', 'alerts']],
  ] as const)('%s', (kind, upper, lower) => {
    const layout = resolveLayout(SAMPLES[kind])
    expect(ids(layout.upper)).toEqual(upper)
    expect(ids(layout.lower)).toEqual(lower)
  })

  it('opens every kind on its default tabs, and every default exists for that kind', () => {
    for (const kind of DETAIL_KINDS) {
      const layout = resolveLayout(SAMPLES[kind])
      expect([layout.upperTab, layout.lowerTab]).toEqual([
        DEFAULT_TABS[kind].upper,
        DEFAULT_TABS[kind].lower,
      ])
      expect(ids(layout.upper)).toContain(layout.upperTab)
      expect(ids(layout.lower)).toContain(layout.lowerTab)
    }
  })

  it('never uses an instrument-level exception on a default tab', () => {
    for (const tab of TABS.filter((t) => t.only)) {
      for (const kind of tab.kinds) {
        expect(Object.values(DEFAULT_TABS[kind])).not.toContain(tab.id)
      }
    }
  })

  it('drops 零股 for a listed security without odd lots (a warrant)', () => {
    expect(detailKindOf('tse:030001')).toBe('stock')
    expect(ids(resolveLayout('tse:030001').lower)).not.toContain('oddLot')
  })

  it('gives each kind its own 籌碼 sub-tabs', () => {
    expect(ids(resolveLayout('tse:2330').subsOf('chips'))).toEqual([
      'institutional',
      'margin',
      'holders',
      'brokers',
    ])
    expect(ids(resolveLayout('fut:WTX&').subsOf('chips'))).toEqual(['spot', 'futures', 'options'])
    // One section: no sub-tab row.
    expect(ids(resolveLayout('otc:o00').subsOf('chips'))).toEqual(['spot'])
  })

  it('gives a stock’s 基本 five sub-tabs, an ETF’s three and a US stock’s one (no sub-tab row)', () => {
    expect(labels('tse:2330')).toEqual([
      'valuation:評價',
      'revenue:營收',
      'earnings:獲利',
      'dividends:股利',
      'company:公司',
    ])
    expect(labels('tse:0050')).toEqual(['overview:概況', 'holdings:成分', 'dividends:配息'])
    expect(labels('us:AAPL')).toEqual(['valuation:評價'])
  })

  it('never gives one kind two sub-tabs with the same id', () => {
    for (const kind of DETAIL_KINDS) {
      const layout = resolveLayout(SAMPLES[kind])
      for (const tab of layout.upper) {
        const subs = ids(layout.subsOf(tab.id))
        expect(new Set(subs).size).toBe(subs.length)
      }
    }
  })

  it('reopens the remembered tabs and sub-tab', () => {
    const layout = resolveLayout('tse:2330', {
      upper: 'chips',
      lower: 'news',
      subs: { chips: 'brokers' },
    })
    expect([layout.upperTab, layout.lowerTab, layout.subOf('chips')]).toEqual([
      'chips',
      'news',
      'brokers',
    ])
  })

  it('falls back when what is remembered does not exist for this instrument', () => {
    // A tab from the other zone, a tab this kind lacks, a sub-tab of another kind.
    const layout = resolveLayout('tse:t00', {
      upper: 'quote',
      lower: 'book',
      subs: { chips: 'brokers' },
    })
    expect([layout.upperTab, layout.lowerTab, layout.subOf('chips')]).toEqual([
      'intraday',
      'breadth',
      'spot',
    ])
    expect(resolveLayout('tse:030001', { lower: 'oddLot' }).lowerTab).toBe('book')
  })
})

describe('zoneHeights', () => {
  it.each([
    ['popup 560 (on the 45% floor)', 560, 216, 177],
    ['side panel 900', 900, 440, 293],
    ['side panel 800', 800, 380, 253],
    ['short side panel 480', 480, 172, 141],
  ])('%s', (_, page, upper, lower) => {
    expect(zoneHeights(available(page))).toEqual({ upper, lower })
  })

  it('caps the lower zone at 300 px on a tall page', () => {
    expect(zoneHeights(1200).lower).toBe(300)
  })
})

describe('remember: the tabs a device keeps per kind', () => {
  it('records a row’s tab for its kind only, keeping the other row and other kinds', () => {
    const before = { stock: { upper: 'chips', lower: 'news' }, taiex: { upper: 'technical' } }
    const after = remember(before, 'stock', { zone: 'upper', tab: 'fundamentals' })
    expect(after).toEqual({
      stock: { upper: 'fundamentals', lower: 'news' },
      taiex: { upper: 'technical' },
    })
    expect(before.stock.upper).toBe('chips')
  })

  it('records a sub-tab under its upper tab, keeping the other upper tabs’ sub-tabs', () => {
    const before = { stock: { upper: 'chips', subs: { chips: 'margin' } } }
    expect(remember(before, 'stock', { sub: 'valuation', of: 'fundamentals' })).toEqual({
      stock: { upper: 'chips', subs: { chips: 'margin', fundamentals: 'valuation' } },
    })
  })

  it('starts from nothing, and what it records is what the layout reopens on', () => {
    const memory = remember(remember(null, 'etf', { zone: 'lower', tab: 'oddLot' }), 'etf', {
      sub: 'dividends',
      of: 'fundamentals',
    })
    const layout = resolveLayout('tse:0050', memory.etf)
    expect(layout.lowerTab).toBe('oddLot')
    expect(layout.subOf('fundamentals')).toBe('dividends')
    // A stock is another kind: it still opens on its defaults.
    expect(resolveLayout('tse:2330', memory.stock).lowerTab).toBe(DEFAULT_TABS.stock.lower)
  })
})
