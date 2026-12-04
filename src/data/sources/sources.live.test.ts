/**
 * Contract checks against the real upstreams. Run with `pnpm test:live` when touching a source or
 * when docs/research/data-sources.md is re-verified. A failure here means the upstream changed
 * (or blocked us), not that our code regressed.
 */
import { describe, expect, it } from 'vitest'

import { NASDAQ, TAIEX, TPEX_INDEX, TX_NEAR } from '@/domain/instrument'

import { fetchMisQuotes } from './mis/stock-info'
import { fetchYahooCandles } from './yahoo/chart'
import { fetchTpexDirectory } from './tpex/mainboard-quotes'
import { fetchTwseHolidays } from './twse/holiday-schedule'
import { fetchTwseDirectory } from './twse/stock-day-all'
import { searchYahooUs } from './yahoo/autocomplete'
import { fetchYahooQuotes } from './yahoo/stock-list'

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

describe('Yahoo stockList', () => {
  it('returns quotes for futures, US stocks and indices in one call', async () => {
    const ids = [TX_NEAR, 'us:AAPL', NASDAQ] as const
    const quotes = await fetchYahooQuotes(ids)
    expect(Object.keys(quotes).toSorted()).toEqual([...ids].toSorted())
  })
})

describe('Yahoo ApacLibraCharts across venues', () => {
  it('returns daily bars for futures and US stocks', async () => {
    const charts = await fetchYahooCandles([TX_NEAR, 'us:AAPL'], 'd')
    expect(charts[TX_NEAR]?.length).toBeGreaterThan(20)
    expect(charts['us:AAPL']?.length).toBeGreaterThan(100)
  })
})

describe('Search directory sources', () => {
  it('TWSE STOCK_DAY_ALL lists over a thousand securities including 2330', async () => {
    const entries = await fetchTwseDirectory()
    expect(entries.length).toBeGreaterThan(1000)
    expect(entries.some((entry) => entry.id === 'tse:2330')).toBe(true)
  })

  it('TPEx mainboard quotes lists OTC securities', async () => {
    const entries = await fetchTpexDirectory()
    expect(entries.length).toBeGreaterThan(500)
  })

  it('Yahoo autocomplete finds US tickers', async () => {
    const entries = await searchYahooUs('nvda')
    expect(entries[0]?.id).toBe('us:NVDA')
  })
})

describe('TWSE holiday schedule', () => {
  it('lists the current year holidays', async () => {
    const year = new Date().getFullYear()
    const holidays = await fetchTwseHolidays(year)
    expect(holidays.some((date) => date === `${year}-01-01`)).toBe(true)
  })
})
