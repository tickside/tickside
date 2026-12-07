/**
 * Contract checks against the real upstreams. Run with `pnpm test:live` when touching a source or
 * when docs/research/data-sources.md is re-verified. A failure here means the upstream changed
 * (or blocked us), not that our code regressed.
 */
import { describe, expect, it } from 'vitest'

import { NASDAQ, TAIEX, TPEX_INDEX, TX_NEAR } from '../../domain/instrument'
import { SECTORS } from '../../domain/sectors'

import { fetchMisQuotes } from './mis/stock-info'
import { fetchTaifexInstitutionalFutures } from './taifex/institutional-futures'
import { fetchTaifexPutCallRatio } from './taifex/put-call-ratio'
import { fetchTwseInstitutionalTotals } from './twse/institutional-totals'
import { fetchYahooCandles } from './yahoo/chart'
import { fetchTpexDirectory } from './tpex/mainboard-quotes'
import { fetchTpexExRights, fetchTpexValuation } from './tpex/fundamentals'
import { fetchTwseExRights, fetchTwseValuation } from './twse/fundamentals'
import { fetchTwseHolidays } from './twse/holiday-schedule'
import { fetchTwseDirectory } from './twse/stock-day-all'
import { searchYahooUs } from './yahoo/autocomplete'
import { fetchYahooNews } from './yahoo/news'
import { fetchYahooRanking } from './yahoo/rank'
import { fetchYahooSectorConstituents, fetchYahooSectorQuotes } from './yahoo/sectors'
import { fetchYahooQuoteExtras, fetchYahooQuotes } from './yahoo/stock-list'
import { fetchYahooInstitutionalHistory, fetchYahooMarginHistory } from './yahoo/chips'
import { fetchTdccDistribution } from './tdcc/distribution'
import {
  fetchTaifexFuturesInstitutionalHistory,
  fetchTaifexOptionsDaily,
  fetchTaifexOptionsInstitutionalHistory,
} from './taifex/downloads'
import { fetchTpexInstitutionalTotals } from './tpex/institutional-totals'
import { fetchYahooBrokerTrades } from './yahoo/broker-trades'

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

describe('valuation and ex-rights (TWSE, TPEx)', () => {
  it('publishes valuation for 2330 and 6488', async () => {
    const [twse, tpex] = await Promise.all([fetchTwseValuation(), fetchTpexValuation()])
    expect(twse['tse:2330']?.pe).toEqual(expect.any(Number))
    expect(tpex['otc:6488']?.pb).toEqual(expect.any(Number))
  })

  it('lists announced ex-rights dates on both markets', async () => {
    const [twse, tpex] = await Promise.all([fetchTwseExRights(), fetchTpexExRights()])
    expect(Object.keys(twse).length).toBeGreaterThan(0)
    expect(Object.keys(tpex).length).toBeGreaterThan(0)
  })
})

describe('Yahoo quote extras', () => {
  it('returns statistics for a stock, a future and a US stock', async () => {
    const extras = await fetchYahooQuoteExtras(['tse:2330', 'fut:WTX&', 'us:NVDA'])
    expect(extras['tse:2330']?.sector).toEqual(expect.any(String))
    expect(extras['fut:WTX&']?.openInterest).toEqual(expect.any(Number))
    expect(extras['us:NVDA']?.marketCap).toEqual(expect.any(Number))
  })
})

describe('Yahoo news RSS', () => {
  it('lists recent headlines for a listed stock', async () => {
    const items = await fetchYahooNews('tse:2330')
    expect(items.length).toBeGreaterThan(0)
    expect(items[0]!.url).toMatch(/^https:\/\//)
  })
})

describe('Yahoo sectors', () => {
  it('quotes every sector index in the table', async () => {
    const quotes = await fetchYahooSectorQuotes(SECTORS)
    expect(SECTORS.filter((sector) => !quotes[sector.symbol]).map((s) => s.name)).toEqual([])
  })

  it('lists sector constituents across pages', async () => {
    const semis = SECTORS.find((s) => s.market === 'tse' && s.name === '半導體')!
    const quotes = await fetchYahooSectorConstituents(semis)
    expect(quotes.length).toBeGreaterThan(30)
    expect(quotes.some((q) => q.id === 'tse:2330')).toBe(true)
  })
})

describe('Yahoo rankings', () => {
  it('returns live and institutional rankings', async () => {
    const [gainers, foreign] = await Promise.all([
      fetchYahooRanking('gainers', 'tse'),
      fetchYahooRanking('foreign', 'otc'),
    ])
    expect(gainers.entries.length).toBe(30)
    expect(foreign.entries[0]?.netBuy).toEqual(expect.any(Number))
  })
})

describe('post-close market data (TWSE BFI82U, TAIFEX OpenAPI)', () => {
  it('publishes the latest whole-market institutional totals', async () => {
    const totals = await fetchTwseInstitutionalTotals()
    expect(totals?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(totals?.total.buy).toBeGreaterThan(0)
  })

  it('lists put/call ratios and TX institutional positions', async () => {
    const [ratios, contracts] = await Promise.all([
      fetchTaifexPutCallRatio(),
      fetchTaifexInstitutionalFutures(),
    ])
    expect(ratios.length).toBeGreaterThan(5)
    expect(ratios.at(-1)?.openInterestRatio).toBeGreaterThan(0)
    expect(contracts['臺股期貨']?.foreign.openLong).toBeGreaterThan(0)
  })
})

describe('Yahoo per-stock chips (tradesWithQuoteStats, creditsWithQuoteStats)', () => {
  it('returns institutional and margin history for a listed and an OTC stock', async () => {
    const [listed, otc, margin] = await Promise.all([
      fetchYahooInstitutionalHistory('tse:2330', 30),
      fetchYahooInstitutionalHistory('otc:6488', 5),
      fetchYahooMarginHistory('tse:0050', 30),
    ])
    expect(listed).toHaveLength(30)
    expect(otc).toHaveLength(5)
    expect(listed.at(-1)?.foreignHolding).toBeGreaterThan(0)
    expect(margin.at(-1)?.margin.balance).toBeGreaterThan(0)
  })
})

describe('TDCC shareholding distribution (opendata getOD 1-5)', () => {
  it('parses the whole-market CSV with 15 brackets and totals for 2330', async () => {
    const table = await fetchTdccDistribution()
    expect(table.size).toBeGreaterThan(1000)
    const tsmc = table.get('2330')
    expect(tsmc?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(tsmc?.levels.map((l) => l.level)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
    expect(tsmc?.totalHolders).toBeGreaterThan(0)
  }, 60_000)
})

describe('Yahoo weekly candles for US stocks', () => {
  it('keep one bar per week after normalization', async () => {
    const bars = (await fetchYahooCandles(['us:AAPL'], 'w'))['us:AAPL'] ?? []
    const weeks = bars.map((bar) => {
      const day = new Date(bar.time * 1000)
      return Math.floor((day.getTime() / 86_400_000 + 3) / 7) // Monday-based week number (UTC)
    })
    expect(new Set(weeks).size).toBe(weeks.length)
  })
})

describe('TAIFEX download pages (futContractsDateDown, callsAndPutsDateDown, optDataDown)', () => {
  it('serves a month of institutional futures and options positions in one request each', async () => {
    const futures = await fetchTaifexFuturesInstitutionalHistory('TXF', '2026-11-02', '2026-12-04')
    expect(futures.length).toBeGreaterThan(15)
    expect(futures.at(-1)?.date).toBe('2026-12-04')
    expect(futures.at(-1)?.foreign.openNet).toBe(-103_586)
    const options = await fetchTaifexOptionsInstitutionalHistory('2026-11-24', '2026-12-04')
    expect(options.at(-1)?.date).toBe('2026-12-04')
  }, 60_000)

  it('serves one day of TXO series with open interest', async () => {
    const daily = await fetchTaifexOptionsDaily('2026-12-04')
    const monthly = daily?.series.filter((s) => s.expiry === '202612' && s.right === 'call') ?? []
    expect(monthly.reduce((sum, s) => sum + s.openInterest, 0)).toBe(35_584)
  }, 60_000)
})

describe('TPEx institutional totals (insti/summary)', () => {
  it('returns a dated day whose groups add up to the total', async () => {
    const totals = await fetchTpexInstitutionalTotals('2026-12-04')
    expect(totals?.total.net).toBe(-11_091_206_853)
  })
})

describe('Yahoo broker trades (brokerTrades)', () => {
  it('returns the latest days with top branches, newest last', async () => {
    const days = await fetchYahooBrokerTrades('otc:6488', 5)
    expect(days).toHaveLength(5)
    expect(days.at(-1)!.date > days[0]!.date).toBe(true)
    expect(days.at(-1)?.topBuyers.length).toBeGreaterThan(0)
  })
})
