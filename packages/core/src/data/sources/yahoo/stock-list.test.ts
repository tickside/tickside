import { afterEach, describe, expect, it, vi } from 'vitest'

import { SP500, TAIEX, TPEX_INDEX, TX_NEAR, yahooLookup } from '../../../domain/instrument'

import extrasFixture from '../../../../tests/fixtures/yahoo/stock-list-extras.json'
import indicesFixture from '../../../../tests/fixtures/yahoo/stock-list-indices.json'
import fixture from '../../../../tests/fixtures/yahoo/stock-list.json'
import {
  fetchYahooQuotes,
  normalizeQuoteExtras,
  normalizeStockList,
  stockListExtrasSchema,
  stockListResponseSchema,
} from './stock-list'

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
