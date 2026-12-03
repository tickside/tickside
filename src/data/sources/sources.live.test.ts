/**
 * Contract checks against the real upstreams. Run with `pnpm test:live` when touching a source or
 * when docs/research/data-sources.md is re-verified. A failure here means the upstream changed
 * (or blocked us), not that our code regressed.
 */
import { describe, expect, it } from 'vitest'

import { TAIEX, TPEX_INDEX } from '@/domain/symbol'

import { fetchMisQuotes } from './mis/stock-info'
import { fetchYahooCandles } from './yahoo/chart'

describe('MIS getStockInfo', () => {
  it('returns quotes for stocks and both headline indices in one call', async () => {
    const quotes = await fetchMisQuotes(['tse:2330', 'otc:6488', TAIEX, TPEX_INDEX])
    expect(Object.keys(quotes).toSorted()).toEqual(['otc:6488', 'otc:o00', 'tse:2330', 'tse:t00'])
    expect(quotes['tse:2330']?.prevClose).toBeGreaterThan(0)
  })
})

describe('Yahoo ApacLibraCharts', () => {
  it.each(['d', 'w', 'm'] as const)('period=%s returns OHLCV bars', async (period) => {
    const charts = await fetchYahooCandles(['tse:2330'], period)
    expect(charts['tse:2330']?.length).toBeGreaterThan(100)
  })
})
