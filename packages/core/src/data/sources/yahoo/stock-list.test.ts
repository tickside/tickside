import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../../http/rate-limiter'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'

import { SP500, TAIEX, TPEX_INDEX, TX_NEAR, yahooLookup } from '../../../domain/instrument'

import extrasFixture from '../../../../tests/fixtures/yahoo/stock-list-extras.json'
import indicesFixture from '../../../../tests/fixtures/yahoo/stock-list-indices.json'
import limitDownFixture from '../../../../tests/fixtures/yahoo/stock-list-limit-down.json'
import limitUpFixture from '../../../../tests/fixtures/yahoo/stock-list-limit-up.json'
import orderFlowFixture from '../../../../tests/fixtures/yahoo/stock-list-order-flow.json'
import fixture from '../../../../tests/fixtures/yahoo/stock-list.json'
import {
  fetchYahooQuoteExtras,
  fetchYahooQuotes,
  normalizeQuoteExtras,
  normalizeStockList,
  stockListExtrasSchema,
  stockListResponseSchema,
} from './stock-list'

// Requests are what is counted here, not the source's pace.
vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

const IDS = [TX_NEAR, 'us:AAPL', SP500, TAIEX] as const

describe('normalizeStockList (recorded 2026-12-03 ~18:00 Taipei: futures night session, US closed)', () => {
  const quotes = normalizeStockList(stockListResponseSchema.parse(fixture), yahooLookup(IDS))

  it('maps every venue back to the requested id, whatever order Yahoo returns', () => {
    expect(Object.keys(quotes).toSorted()).toEqual([...IDS].toSorted())
  })

  it('parses futures with contract-unit depth', () => {
    const tx = quotes[TX_NEAR]!
    expect(tx).toMatchObject({ name: '台指期近一', price: 41573, prevClose: 42022, limitUp: 46224 })
    expect(tx.bids[0]).toEqual({ price: 41573, size: 2 })
    expect(tx.asks[0]).toEqual({ price: 41578, size: 1 })
    expect(tx.volume).toBe(8681)
    expect(tx.time).toBe(Date.parse('2026-12-03T09:56:24Z'))
  })

  it('parses US equities, which have no depth and no price limits', () => {
    const aapl = quotes['us:AAPL']!
    expect(aapl).toMatchObject({ price: 350.95, prevClose: 351.19, limitUp: null, limitDown: null })
    expect(aapl.bids).toEqual([])
  })

  it('treats "-" depth placeholders on indices as no depth', () => {
    expect(quotes[TAIEX]?.bids).toEqual([])
  })

  it('converts Taiwan stock volume from shares to lots', () => {
    expect(quotes[TAIEX]?.volume).toBe(10037430)
  })
})

describe('normalizeStockList (recorded 2026-12-10 10:45 Taipei: TW session, 3715 locked limit-up)', () => {
  const quotes = normalizeStockList(
    stockListResponseSchema.parse(limitUpFixture),
    yahooLookup(['tse:3715', 'tse:2330']),
  )

  it('keeps the market-order queue Yahoo labels 市價, in lots, ahead of the priced levels', () => {
    const locked = quotes['tse:3715']!
    expect(locked.price).toBe(162.5)
    expect(locked.limitUp).toBe(162.5)
    expect(locked.bids.slice(0, 2)).toEqual([
      { price: 'market', size: 9123 },
      { price: 162.5, size: 2461 },
    ])
    // Nothing offered at a locked limit: Yahoo's "-" levels are no levels.
    expect(locked.asks).toEqual([])
  })

  it('parses a stock trading normally with lot-sized depth and the trade time', () => {
    const tsmc = quotes['tse:2330']!
    expect(tsmc).toMatchObject({ price: 2115, prevClose: expect.any(Number) })
    expect(tsmc.bids[0]).toEqual({ price: 2115, size: 135 })
    expect(tsmc.asks[0]).toEqual({ price: 2120, size: 129 })
    expect(tsmc.time).toBe(Date.parse('2026-12-10T02:45:10Z'))
  })
})

describe('normalizeStockList (recorded 2026-12-11 11:33 Taipei: locked limit-downs)', () => {
  const quotes = normalizeStockList(
    stockListResponseSchema.parse(limitDownFixture),
    yahooLookup(['tse:2465', 'tse:3189', 'tse:4722']),
  )

  it('keeps the market sell queue Yahoo labels "-", as MIS lists it with 0.0000', () => {
    // MIS at the same minute: 2465 a=0.0000_95.4000_…, f=370_120_…; 3189 f=599_489_….
    expect(quotes['tse:2465']!.asks.slice(0, 2)).toEqual([
      { price: 'market', size: 366 },
      { price: 95.4, size: 121 },
    ])
    expect(quotes['tse:3189']!.asks[0]).toEqual({ price: 'market', size: 598 })
    // Nothing bid at a locked limit-down: the bids' "-" levels have no size.
    expect(quotes['tse:2465']!.bids).toEqual([])
  })

  it('has no market level when the limit-down queue holds only priced orders', () => {
    expect(quotes['tse:4722']!.asks[0]).toEqual({ price: 95.4, size: 37 })
    expect(quotes['tse:4722']!.asks).toHaveLength(5)
  })
})

describe('fetchYahooQuotes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('requests all symbols in one call with reserved characters encoded', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify(fixture)),
    )
    vi.stubGlobal('fetch', fetchMock)
    await fetchYahooQuotes(IDS)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('symbols=WTX%26,AAPL,%5EGSPC,%5ETWII'),
      expect.anything(),
    )
  })
})

describe('normalizeQuoteExtras (recorded 2026-12-04 ~13:00 Taipei: TW session, US closed)', () => {
  const ids = ['tse:2330', 'tse:0050', TX_NEAR, 'us:NVDA'] as const
  const extras = normalizeQuoteExtras(stockListExtrasSchema.parse(extrasFixture), yahooLookup(ids))

  it('reads Taiwan stock statistics with inside/outside volume in lots', () => {
    expect(extras['tse:2330']).toMatchObject({
      avgPrice: 2297,
      inside: 8595,
      outside: 9073,
      turnover: 45286.6e6,
      sector: '半導體',
      eps: null,
      openInterest: null,
    })
  })

  it('scales futures inside/outside volume from thousands to contracts', () => {
    const tx = extras[TX_NEAR]!
    expect(tx.inside).toBeCloseTo(57_305, 6)
    expect(tx.outside).toBeCloseTo(54_854, 6)
    expect(tx.openInterest).toBe(129_699)
    expect(tx.avgPrice).toBeNull() // "-"
  })

  it('reads US fundamentals, expanding the market-cap suffix', () => {
    expect(extras['us:NVDA']).toMatchObject({
      eps: 9.31,
      pe: 16.17,
      marketCap: 3.636e12,
      high52: 243.37,
      low52: 124.5,
      inside: null,
      avgPrice: null,
    })
  })
})

describe('normalizeQuoteExtras for indices (recorded 2026-12-04 13:20 Taipei, in session)', () => {
  const extras = normalizeQuoteExtras(
    stockListExtrasSchema.parse(indicesFixture),
    yahooLookup([TAIEX, TPEX_INDEX]),
  )

  it('reads market breadth from indexMeta', () => {
    expect(extras[TAIEX]!.breadth).toEqual({
      up: 273,
      limitUp: 17,
      down: 1007,
      limitDown: 1,
      unchanged: 81,
      noTrade: 22,
      // In session: all 17 limit-ups still had only bids.
      lockedLimitUp: 17,
      lockedLimitDown: 0,
    })
    expect(extras[TPEX_INDEX]!.breadth?.up).toBe(386)
  })

  it('reads index turnover in TWD', () => {
    expect(extras[TAIEX]!.turnover).toBe(791_001e6)
  })

  it('has no breadth for a stock, nor for a future whose indexMeta is all zeros', () => {
    const zeros = Object.fromEntries(
      [
        'upCount',
        'limitUpCount',
        'downCount',
        'limitDownCount',
        'unchangeCount',
        'noDealCount',
      ].map((key) => [key, { raw: '0' }]),
    )
    const future = normalizeQuoteExtras(
      stockListExtrasSchema.parse([{ symbol: 'WTX&', indexMeta: zeros }]),
      yahooLookup([TX_NEAR]),
    )
    expect(future[TX_NEAR]!.breadth).toBeNull()

    const stocks = normalizeQuoteExtras(
      stockListExtrasSchema.parse(extrasFixture),
      yahooLookup(['tse:2330']),
    )
    expect(stocks['tse:2330']!.breadth).toBeNull()
  })
})

describe('normalizeQuoteExtras: order flow and previous volume (recorded 2026-12-08 16:36 Taipei: TW closed, futures night session)', () => {
  const NEXT = 'fut:WTX@' as const
  const extras = normalizeQuoteExtras(
    stockListExtrasSchema.parse(orderFlowFixture),
    yahooLookup([TAIEX, TPEX_INDEX, TX_NEAR, NEXT, 'tse:2330']),
  )

  it("reads the whole market's cumulative orders, in lots", () => {
    expect(extras[TAIEX]!.orderFlow).toEqual({
      bidOrders: 33_025_785,
      askOrders: 32_448_271,
      bidVolume: 24_074_370,
      askVolume: 11_327_892,
      trades: 2_050_280,
      tradedVolume: 8_424_101,
    })
  })

  // Locked counts are not a subset of limit counts: TPEx had 6 locked down but 4 limit-down,
  // inferred to include stocks with no trade yet whose only orders sit at the limit.
  it('reads locked limit counts apart from limit counts', () => {
    expect(extras[TAIEX]!.breadth).toMatchObject({ limitUp: 19, lockedLimitUp: 16 })
    expect(extras[TPEX_INDEX]!.breadth).toMatchObject({
      limitUp: 27,
      lockedLimitUp: 24,
      limitDown: 4,
      lockedLimitDown: 6,
    })
  })

  it("reads a future's order flow in contracts, per session, without trades", () => {
    expect(extras[TX_NEAR]!.orderFlow).toEqual({
      bidOrders: 2545,
      askOrders: 2529,
      bidVolume: 3937,
      askVolume: 3773,
      trades: null,
      tradedVolume: 2778,
    })
    expect(extras[NEXT]!.orderFlow?.askVolume).toBe(681)
    // Futures still have no breadth.
    expect(extras[TX_NEAR]!.breadth).toBeNull()
  })

  it('reads the previous volume in lots for stocks and contracts for futures; none for indices', () => {
    expect(extras['tse:2330']!.prevVolume).toBe(31_143)
    // During the night session the previous trading day is today's day session.
    expect(extras[TX_NEAR]!.prevVolume).toBe(98_886)
    expect(extras[TAIEX]!.prevVolume).toBeNull()
  })

  it('has no order flow for a stock', () => {
    expect(extras['tse:2330']!.orderFlow).toBeNull()
  })
})

const symbolsIn = (url: string) => /symbols=([^&]*)/.exec(url)![1]!.split(',')

describe('stockList batching (at most 50 symbols per request; 100 is HTTP 400)', () => {
  afterEach(() => vi.unstubAllGlobals())
  const ids = Array.from({ length: 120 }, (_, i) => `tse:${1100 + i}` as const)

  for (const [name, fetchAll] of [
    ['quotes', fetchYahooQuotes],
    ['extras', fetchYahooQuoteExtras],
  ] as const) {
    it(`splits ${name} into requests of at most 50 and covers every symbol once`, async () => {
      const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
        async () => new Response('[]'),
      )
      vi.stubGlobal('fetch', fetchMock)
      await fetchAll(ids)
      const batches = fetchMock.mock.calls.map(([url]) => symbolsIn(url))
      expect(batches.map((b) => b.length)).toEqual([50, 50, 20])
      expect(batches.flat()).toEqual(ids.map((id) => `${id.slice(4)}.TW`))
    })
  }

  it('merges every batch into one record, not just one of them', async () => {
    const rows = stockListExtrasSchema.parse(orderFlowFixture)
    const stock = rows.filter((r) => r.symbol === '2330.TW')
    const index = rows.filter((r) => r.symbol === '^TWII')
    // ^TWII leads the first batch of 50; 2330 sits alone in the second.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body = url.includes('%5ETWII') ? index : url.includes('2330.TW') ? stock : []
        return new Response(JSON.stringify(body))
      }),
    )
    const result = await fetchYahooQuoteExtras([TAIEX, ...ids.slice(0, 49), 'tse:2330'])
    expect(Object.keys(result).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'tse:2330',
      'tse:t00',
    ])
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one quote and reports it, keeping the rest of the batch', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = fixture
    const broken = [first, { ...first, symbol: 1 }, ...rest]
    expect(normalizeStockList(stockListResponseSchema.parse(broken), yahooLookup(IDS))).toEqual(
      normalizeStockList(stockListResponseSchema.parse(fixture), yahooLookup(IDS)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'stockList', reason: expect.stringContaining('symbol') },
    ])
  })

  it("leaves out that one symbol's statistics and reports it, keeping the others", () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const ids = ['tse:2330', 'tse:0050', TX_NEAR, 'us:NVDA'] as const
    const [first, ...rest] = extrasFixture
    const broken = [first, { ...first, avgPrice: true }, ...rest]
    expect(normalizeQuoteExtras(stockListExtrasSchema.parse(broken), yahooLookup(ids))).toEqual(
      normalizeQuoteExtras(stockListExtrasSchema.parse(extrasFixture), yahooLookup(ids)),
    )
    expect(seen).toEqual([
      { source: 'yahoo', list: 'stockList/extras', reason: expect.stringContaining('avgPrice') },
    ])
  })
})
