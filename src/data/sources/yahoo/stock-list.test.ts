import { afterEach, describe, expect, it, vi } from 'vitest'

import { SP500, TAIEX, TX_NEAR, yahooLookup } from '@/domain/instrument'

import fixture from '../../../../tests/fixtures/yahoo/stock-list.json'
import { fetchYahooQuotes, normalizeStockList, stockListResponseSchema } from './stock-list'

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
