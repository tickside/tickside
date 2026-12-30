/**
 * Contract checks against the real upstreams. Run with `pnpm test:live` when touching a source or
 * when docs/research/data-sources.md is re-verified. A failure here means the upstream changed
 * (or blocked us), not that our code regressed.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setSkippedRowObserver, type SkippedRow } from '../http/skipped-rows'

import { NASDAQ, TAIEX, TPEX_INDEX, TX_NEAR } from '../../domain/instrument'
import { activeSession, MARKETS } from '../../domain/market'
import { SECTORS } from '../../domain/sectors'

import { fetchCmoneyGroups } from './cmoney/groups'
import { fetchMisEtfNav } from './mis/etf-nav'
import { fetchMisAfterHoursOddLots, fetchMisOddLots } from './mis/odd-lot'
import { fetchMisQuotes } from './mis/stock-info'
import { NASDAQ_API } from './nasdaq/client'
import { fetchNasdaqExtended, nasdaqTradeTime, nasdaqWatchlistSchema } from './nasdaq/watchlist'
import { fetchTaifexInstitutionalFutures } from './taifex/institutional-futures'
import { fetchTaifexMisQuotes } from './taifex/mis-quotes'
import { fetchTaifexPutCallRatio } from './taifex/put-call-ratio'
import { createTdccQuerySession } from './tdcc/query'
import { fetchYahooHolderStats } from './yahoo/holder-stats'
import {
  fetchYahooCalendar,
  fetchYahooDividends,
  fetchYahooMonthlyRevenue,
  fetchYahooPeRiver,
  fetchYahooCompany,
  fetchYahooQuarterlyResults,
} from './yahoo/fundamentals'
import { fetchYahooTradeSnapshots, fetchYahooVolumeProfile } from './yahoo/trade-detail'
import { STOCK_GROUP_NAMES } from '../../domain/stock-groups'
import {
  fetchTwseInstitutionalSpan,
  fetchTwseInstitutionalTotals,
} from './twse/institutional-totals'
import { fetchYahooCandles } from './yahoo/chart'
import { fetchTpexDirectory } from './tpex/mainboard-quotes'
import { fetchTpexExRights, fetchTpexValuation } from './tpex/fundamentals'
import { fetchTwseExRights, fetchTwseValuation } from './twse/fundamentals'
import { fetchTwseMonthlyRevenue } from './twse/monthly-revenue'
import { fetchTpexMonthlyRevenue } from './tpex/monthly-revenue'
import { fetchTwseHolidays } from './twse/holiday-schedule'
import {
  fetchTwseAdjustments,
  fetchTwseShareChanges,
  fetchTwseDayChanges,
  fetchTwseMarketDay,
  TWSE_MARKET_DAYS_FROM,
} from './twse/market-day'
import {
  fetchTpexAdjustments,
  fetchTpexShareChanges,
  fetchTpexDayChanges,
  fetchTpexMarketDay,
  TPEX_MARKET_DAYS_FROM,
} from './tpex/market-day'
import { isCommonStockCode, type MarketDay } from '../../domain/market-day'
import type { MarketSheet } from '../../domain/market-sheet'
import {
  fetchTpexDayTrades,
  fetchTpexInstitutional,
  fetchTpexMargin,
  fetchTpexOwnership,
} from './tpex/market-sheets'
import {
  fetchTwseDayTrades,
  fetchTwseInstitutional,
  fetchTwseMargin,
  fetchTwseOwnership,
} from './twse/market-sheets'
import { taipeiDate } from '../../domain/market'
import { fetchTwseDirectory } from './twse/stock-day-all'
import { searchYahooUs } from './yahoo/autocomplete'
import { fetchYahooNews } from './yahoo/news'
import { fetchYahooRanking, RANKING_PAGE_MAX } from './yahoo/rank'
import {
  fetchYahooClassPageGroups,
  fetchYahooGroupConstituents,
  fetchYahooSectorConstituents,
  fetchYahooSectorQuotes,
  fetchYahooConceptsOf,
  fetchYahooTopConcepts,
} from './yahoo/sectors'
import { fetchYahooQuoteExtras, fetchYahooQuotes } from './yahoo/stock-list'
import { fetchYahooInstitutionalHistory, fetchYahooMarginHistory } from './yahoo/chips'
import { fetchTdccDistribution } from './tdcc/distribution'
import {
  fetchTaifexFuturesInstitutionalHistory,
  fetchTaifexOptionsDaily,
  fetchTaifexPutCallHistory,
  fetchTaifexOptionsInstitutionalHistory,
} from './taifex/downloads'
import {
  fetchTpexInstitutionalSpan,
  fetchTpexInstitutionalTotals,
} from './tpex/institutional-totals'
import { fetchYahooBrokerTrades } from './yahoo/broker-trades'
import { fetchYahooEtfProfile, fetchYahooEtfsHolding } from './yahoo/etf'
import { fetchYahooScreenerCount } from './yahoo/screener'
import {
  fetchTpexAttention,
  fetchTpexAttentionWarnings,
  fetchTpexDispositions,
} from './tpex/announcements'
import {
  fetchTwseAttention,
  fetchTwseAttentionWarnings,
  fetchTwseDispositions,
} from './twse/announcements'

// A list leaves out a row it cannot read (ADR 0022) and the app goes on; here that is still a
// failure, so a change of format in a single row shows up before a user meets it.
let skipped: SkippedRow[] = []
beforeEach(() => {
  skipped = []
  setSkippedRowObserver((row) => skipped.push(row))
})
afterEach(() => {
  setSkippedRowObserver(null)
  if (skipped.length > 0) {
    throw new Error(`rows left out because they could not be read: ${JSON.stringify(skipped)}`)
  }
})

describe('MIS getStockInfo', () => {
  it('returns quotes for stocks and both headline indices in one call', async () => {
    const quotes = await fetchMisQuotes(['tse:2330', 'otc:6488', TAIEX, TPEX_INDEX])
    expect(Object.keys(quotes).toSorted()).toEqual(['otc:6488', 'otc:o00', 'tse:2330', 'tse:t00'])
    expect(quotes['tse:2330']?.prevClose).toBeGreaterThan(0)
  })
})

describe('a code that does not exist', () => {
  // An answer without it, never an error: what tells an unknown instrument from a source down.
  it('is left out by MIS and Yahoo, alone or beside a real one', async () => {
    expect(await fetchMisQuotes(['tse:9999'])).toEqual({})
    expect(Object.keys(await fetchMisQuotes(['tse:9999', 'tse:2330']))).toEqual(['tse:2330'])
    expect(await fetchYahooQuotes(['tse:9999'])).toEqual({})
    expect(Object.keys(await fetchYahooQuotes(['tse:9999', 'tse:2330']))).toEqual(['tse:2330'])
  })
})

describe('MIS odd lots', () => {
  it('returns the intraday odd-lot book in shares for a stock and an ETF', async () => {
    const books = await fetchMisOddLots(['tse:2330', 'tse:0050'])
    expect(books['tse:2330']?.prevClose).toBeGreaterThan(0)
    expect(books['tse:0050']?.prevClose).toBeGreaterThan(0)
  })

  it('carries the after-hours auction fields in getStockInfo once it has run', async () => {
    const auctions = await fetchMisAfterHoursOddLots(['tse:2330'])
    // Before the first 14:30 auction MIS may have none; when it has one, it is dated.
    for (const auction of Object.values(auctions)) expect(auction.time).toBeGreaterThan(0)
  })
})

describe('MIS ETF NAV (all_etf.txt)', () => {
  it('estimates NAVs for listed and OTC ETFs', async () => {
    const navs = await fetchMisEtfNav(['tse:0050', 'otc:00679B'])
    expect(navs['tse:0050']?.estimatedNav).toBeGreaterThan(0)
    expect(navs['otc:00679B']?.estimatedNav).toBeGreaterThan(0)
  })
})

describe('Nasdaq watchlist', () => {
  it('answers a stock and an ETF with their class and a readable trade time', async () => {
    const url = `${NASDAQ_API}/quote/watchlist?symbol=aapl%7cstocks&symbol=spy%7cetf`
    const response = nasdaqWatchlistSchema.parse(await (await fetch(url)).json())
    expect(response.status.rCode).toBe(200)
    const rows = new Map(response.data!.map((row) => [row.symbol, row]))
    expect(rows.get('AAPL')?.assetClass).toBe('STOCKS')
    expect(rows.get('SPY')?.assetClass).toBe('ETF')
    expect(nasdaqTradeTime(rows.get('AAPL')?.lastTradeTimestamp)).toBeGreaterThan(
      Date.now() - 4 * 86_400_000,
    )
  })

  // Outside regular hours the latest AAPL and SPY trades are extended-hours ones.
  it.skipIf(activeSession(MARKETS.us, new Date()) !== null)(
    'returns extended trades for a stock and an ETF, learning the ETF’s class',
    async () => {
      const trades = await fetchNasdaqExtended(['us:AAPL', 'us:SPY', 'us:BRK-B'])
      expect(Object.keys(trades)).toEqual(expect.arrayContaining(['us:AAPL', 'us:SPY', 'us:BRK-B']))
      for (const trade of Object.values(trades)) {
        expect(['盤前', '盤後', '夜間']).toContain(trade.session)
        expect(trade.price).toBeGreaterThan(0)
      }
    },
  )
})

describe('TAIFEX MIS quote list', () => {
  it('quotes the near and next months of TX and MTX in both sessions', async () => {
    const [day, night] = await Promise.all([
      fetchTaifexMisQuotes([TX_NEAR, 'fut:WTX@', 'fut:WMT&'], 'day'),
      fetchTaifexMisQuotes([TX_NEAR], 'night'),
    ])
    expect(day[TX_NEAR]?.prevClose).toBeGreaterThan(0)
    expect(day['fut:WTX@']?.prevClose).toBeGreaterThan(0)
    expect(day['fut:WMT&']?.prevClose).toBeGreaterThan(0)
    // 小台 lists weekly contracts first; the near month is a monthly one, named like 小臺指期126.
    expect(day['fut:WMT&']?.name).toMatch(/^小臺指期\d{3}$/)
    expect(night[TX_NEAR]?.prevClose).toBeGreaterThan(0)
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

  it('names every company’s industry with its latest month of revenue', async () => {
    const [listed, otc] = await Promise.all([fetchTwseMonthlyRevenue(), fetchTpexMonthlyRevenue()])
    expect(listed.length).toBeGreaterThan(900)
    expect(otc.length).toBeGreaterThan(700)
    expect(listed.find(({ id }) => id === 'tse:2330')).toMatchObject({ industry: '半導體業' })
    // One name for each industry: the filter lists them once.
    const names = (rows: typeof listed) => new Set(rows.map(({ industry }) => industry))
    expect(names(listed).has('')).toBe(false)
    expect([...names(otc)].filter((name) => /業業|^$/.test(name))).toEqual([])
  })

  it('lists announced ex-rights dates on both markets', async () => {
    const [twse, tpex] = await Promise.all([fetchTwseExRights(), fetchTpexExRights()])
    expect(Object.keys(twse).length).toBeGreaterThan(0)
    expect(Object.keys(tpex).length).toBeGreaterThan(0)
  })
})

describe('attention and disposition announcements (TWSE, TPEx)', () => {
  // A month back always has some on both markets (data-sources §14: about 10 a day each).
  const to = new Date().toISOString().slice(0, 10)
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)

  it('lists attention announcements within the range asked for', async () => {
    const [twse, tpex] = await Promise.all([
      fetchTwseAttention(from, to),
      fetchTpexAttention(from, to),
    ])
    for (const { rows: notices, skipped: unread } of [twse, tpex]) {
      expect(unread).toEqual([])
      expect(notices.length).toBeGreaterThan(0)
      expect(notices.every((n) => n.announced >= from && n.announced <= to)).toBe(true)
    }
  })

  it('lists dispositions whose period overlaps the range, with a matching interval', async () => {
    const [twse, tpex] = await Promise.all([
      fetchTwseDispositions(from, to),
      fetchTpexDispositions(from, to),
    ])
    for (const { rows: dispositions, skipped: unread } of [twse, tpex]) {
      expect(unread).toEqual([])
      expect(dispositions.length).toBeGreaterThan(0)
      expect(dispositions.every((d) => d.to >= from && d.from <= to && d.from <= d.to)).toBe(true)
      expect(dispositions.some((d) => d.matchEveryMinutes !== null)).toBe(true)
    }
  })

  it('reads the latest 注意累計 lists, dated within the last two weeks', async () => {
    // Either list can be empty on a quiet day; when not, every row carries a recent date.
    const [twse, tpex] = await Promise.all([
      fetchTwseAttentionWarnings(),
      fetchTpexAttentionWarnings(),
    ])
    const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
    for (const list of [twse, tpex]) {
      expect(list.warnings.every((w) => w.listed >= since && w.situation !== '')).toBe(true)
    }
    expect(twse.date! >= since).toBe(true)
    expect(twse.warnings.length + tpex.warnings.length).toBeGreaterThan(0)
  })
})

describe('Yahoo quote extras', () => {
  it('returns statistics for a stock, a future and a US stock', async () => {
    const extras = await fetchYahooQuoteExtras(['tse:2330', 'fut:WTX&', 'us:NVDA'])
    expect(extras['tse:2330']?.sector).toEqual(expect.any(String))
    expect(extras['fut:WTX&']?.openInterest).toEqual(expect.any(Number))
    expect(extras['us:NVDA']?.marketCap).toEqual(expect.any(Number))
  })

  it('reads order flow for the index and the near-month future', async () => {
    const extras = await fetchYahooQuoteExtras([TAIEX, TX_NEAR])
    expect(extras[TAIEX]?.orderFlow?.bidOrders).toEqual(expect.any(Number))
    expect(extras[TX_NEAR]?.orderFlow?.askVolume).toEqual(expect.any(Number))
  })

  it('answers a list longer than one batch (50 symbols)', async () => {
    const directory = await fetchTwseDirectory()
    const ids = directory.slice(0, 60).map((entry) => entry.id)
    const extras = await fetchYahooQuoteExtras(ids)
    expect(Object.keys(extras).length).toBeGreaterThan(50)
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

  it('accepts exchange=ALL (whether the top 30 mixes both markets depends on the day)', async () => {
    const all = await fetchYahooRanking('volume', 'all')
    expect(all.entries.length).toBe(30)
    expect(all.entries.every((entry) => /^(tse|otc):/.test(entry.id))).toBe(true)
  })

  it('says how far a ranking goes and pages past one request (both markets rank 200+)', async () => {
    const [tse, all] = await Promise.all([
      fetchYahooRanking('gainers', 'tse', { count: RANKING_PAGE_MAX }),
      fetchYahooRanking('volume', 'all', { count: RANKING_PAGE_MAX + 20 }),
    ])
    expect(tse.total).toBe(100)
    expect(tse.entries).toHaveLength(100)
    expect(all.total).toBeGreaterThan(RANKING_PAGE_MAX)
    expect(all.entries).toHaveLength(RANKING_PAGE_MAX + 20)
    expect(new Set(all.entries.map((e) => e.id)).size).toBe(all.entries.length)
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
    // The newest day's holding may still be null: Yahoo fills it in after the trading figures.
    expect(listed.findLast((d) => d.foreignHolding !== null)?.foreignHolding).toBeGreaterThan(0)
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

describe('institutional totals history (BFI82U, insti/summary)', () => {
  it('reads an old TWSE day and both exchanges week and month sums', async () => {
    // 2010: a single 自營商 row and no 外資自營商 (data-sources §BFI82U).
    const old = await fetchTwseInstitutionalTotals('2010-03-04')
    expect(old).toMatchObject({ dealerSelf: null, foreignDealer: null })
    expect(old?.total.net).toBe(-4_038_996_598)
    const week = await fetchTwseInstitutionalSpan('w', '2026-11-30')
    expect(week).toMatchObject({ from: '2026-11-30', to: '2026-12-04' })
    // The week after a closed Monday answers only for its first trading day (§BFI82U).
    expect(await fetchTwseInstitutionalSpan('w', '2026-09-29')).toMatchObject({ to: '2026-10-02' })
    // A holiday is answered with the week before, which must not pass for this one.
    expect(await fetchTpexInstitutionalSpan('w', '2026-09-28')).toBeNull()
    const month = await fetchTpexInstitutionalSpan('m', '2026-11-15')
    expect(month).toMatchObject({ from: '2026-11-01', to: '2026-11-30' })
    expect(month?.total.net).toBe(-5_344_716_517)
  }, 60_000)
})

describe('TAIFEX put/call history (dlPcRatioDown)', () => {
  it("serves up to 30 days per request, back to TXO's first day", async () => {
    const recent = await fetchTaifexPutCallHistory('2026-11-08', '2026-12-07')
    expect(recent.find((d) => d.date === '2026-12-04')?.openInterestRatio).toBe(0.579)
    const old = await fetchTaifexPutCallHistory('2001-12-01', '2001-12-30')
    expect(old[0]?.date).toBe('2001-12-24')
  }, 60_000)
})

describe('shareholder history (Yahoo holderStats, TDCC qryStock)', () => {
  it('gives two years of major holders and a full TDCC week that agree', async () => {
    const weeks = await fetchYahooHolderStats('tse:2330', { from: '2025-12-01', to: '2025-12-31' })
    const yahoo = weeks.find((w) => w.date === '2025-12-12')
    // data-sources §7.2: 2330 on 2025-12-12 was 1,529 holders, 86.46%, on both sources.
    expect(yahoo).toMatchObject({ majorHolders: 1529, majorRatio: 0.8646 })
    const session = createTdccQuerySession()
    const listed = await session.dates()
    expect(listed.length).toBeGreaterThan(40)
    const tdcc = await session.query('2330', '2025-12-12')
    expect(tdcc?.levels[14]).toMatchObject({ holders: 1529, ratio: 0.8646 })
  }, 60_000)
})

describe('company history (Yahoo revenues, dividendsByYear, symbolCalendars, perRiver)', () => {
  it('gives five years of revenue and EPS, dividends, events and a P/E river for 2330', async () => {
    const [months, quarters, dividends, events, river] = await Promise.all([
      fetchYahooMonthlyRevenue('tse:2330'),
      fetchYahooQuarterlyResults('tse:2330'),
      fetchYahooDividends('tse:2330'),
      fetchYahooCalendar('tse:2330'),
      fetchYahooPeRiver('tse:2330'),
    ])
    expect(months.length).toBeGreaterThanOrEqual(59)
    expect(months[0]!.revenue).toBeGreaterThan(1e11)
    // data-sources §13: 2026-10 was 586,890,319,000, equal to TWSE t187ap05_L.
    expect(months.find((m) => m.month === '2026-10')?.revenue).toBe(586_890_319_000)
    expect(quarters.find((q) => q.quarter === '2026-Q3')?.eps).toBe(29.43)
    expect(dividends.payouts.at(-1)?.fiscalYear).toBe('1991')
    expect(events.length).toBeGreaterThan(0)
    expect(river.multiples).toHaveLength(6)
    expect(river.bands).toHaveLength(6)
  }, 30_000)

  it("gives a company's share count and people, and an ETF none", async () => {
    const [company, etf] = await Promise.all([
      fetchYahooCompany('tse:2330'),
      fetchYahooCompany('tse:0050'),
    ])
    expect(company.shares).toBeGreaterThan(2.5e10)
    expect(company.chairman).toBeTruthy()
    expect(company.business).toBeTruthy()
    expect(etf.shares).toBeNull()
  }, 30_000)

  it('answers an ETF and an OTC stock too', async () => {
    const [etfRevenue, etfDividends, otcRevenue] = await Promise.all([
      fetchYahooMonthlyRevenue('tse:0050'),
      fetchYahooDividends('tse:0050'),
      fetchYahooMonthlyRevenue('otc:6488'),
    ])
    expect(etfRevenue).toEqual([])
    expect(etfDividends.payouts.length).toBeGreaterThan(10)
    expect(otcRevenue.length).toBeGreaterThanOrEqual(59)
  }, 30_000)
})

describe('trade detail (Yahoo priceByVolumes, priceByTimes)', () => {
  it('gives the volume at price for today and the quarter, and 30 snapshots a page', async () => {
    const [day, quarter, otc, page] = await Promise.all([
      fetchYahooVolumeProfile('tse:2330', 'day'),
      fetchYahooVolumeProfile('tse:2330', 'quarter'),
      fetchYahooVolumeProfile('otc:6488', 'day'),
      fetchYahooTradeSnapshots('tse:2330'),
    ])
    // Which day answers before the open is unverified (data-sources §15): assert shapes only.
    expect(day.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(otc.period).toBe('day')
    expect(quarter.bins).toHaveLength(10)
    expect(quarter.bins[0]!.from).toBeLessThan(quarter.bins[0]!.to)
    expect(quarter.support).not.toBeNull()
    expect(page.snapshots.length).toBeLessThanOrEqual(30)
    expect(page.total).toBeGreaterThanOrEqual(page.snapshots.length)
  }, 30_000)

  it('refuses an index', async () => {
    await expect(fetchYahooTradeSnapshots('tse:t00')).rejects.toMatchObject({ kind: 'http' })
  })
})

describe('concept and business groups (Yahoo class page, getClassQuotes, categoryRanks)', () => {
  it('lists the same groups as the constants (update domain/stock-groups.ts when not)', async () => {
    const page = await fetchYahooClassPageGroups()
    expect(page.concept).toEqual([...STOCK_GROUP_NAMES.concept])
    expect(page.conglomerate).toEqual([...STOCK_GROUP_NAMES.conglomerate])
    expect(page.electronics).toEqual([...STOCK_GROUP_NAMES.electronics])
  }, 30_000)

  it('lists members by label and name, and ranks five concepts', async () => {
    const [concept, group, top] = await Promise.all([
      fetchYahooGroupConstituents({ kind: 'concept', name: 'AI人工智慧' }),
      fetchYahooGroupConstituents({ kind: 'conglomerate', name: '台積電' }),
      fetchYahooTopConcepts(),
    ])
    expect(concept.length).toBeGreaterThan(30)
    // The label keeps the 65 台積電 concept stocks out of the group.
    expect(group.map((q) => q.id)).toContain('tse:2330')
    expect(group.length).toBeLessThan(15)
    expect(top).toHaveLength(5)
  }, 30_000)

  it("ranks a stock's own concepts, five at most", async () => {
    const [tsmc, etf] = await Promise.all([
      fetchYahooConceptsOf('tse:2330'),
      fetchYahooConceptsOf('tse:0050'),
    ])
    expect(tsmc.concepts.length).toBeGreaterThan(0)
    expect(tsmc.concepts.length).toBeLessThanOrEqual(5)
    expect(tsmc.concepts.every((c) => STOCK_GROUP_NAMES.concept.includes(c.group.name))).toBe(true)
    expect(etf).toEqual({ concepts: [], complete: true })
  }, 30_000)
})

describe('Yahoo ETF card and holders', () => {
  it('reads an ETF card with dated holdings, and the ETFs holding a stock', async () => {
    const [card, holders, none] = await Promise.all([
      fetchYahooEtfProfile('tse:0050'),
      fetchYahooEtfsHolding('tse:2330'),
      fetchYahooEtfsHolding('tse:0050'),
    ])
    expect(card.benchmark).toBeTruthy()
    expect(card.totalAssets).toBeGreaterThan(1e11)
    expect(card.topHoldings.items.map((h) => h.id)).toContain('tse:2330')
    expect(card.topHoldings.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(card.returns.periods.find((p) => p.period === '1y')?.price).not.toBeNull()
    expect(holders.length).toBeGreaterThan(20)
    expect(holders[0]!.weight).toBeGreaterThan(0.3)
    expect(none).toEqual([])
  }, 30_000)
})

describe('Yahoo screener counts', () => {
  it('counts market-wide matches signed out, within the listed and OTC universe', async () => {
    const [above, below] = await Promise.all([
      fetchYahooScreenerCount([{ id: 'priceMaUp', values: ['price20MaResult'] }]),
      fetchYahooScreenerCount([{ id: 'priceMaDown', values: ['price20MaResult'] }]),
    ])
    // Above plus below the 20-day average is the screener's universe, about 2,000 stocks.
    expect(above.count + below.count).toBeGreaterThan(1500)
    expect(above.count + below.count).toBeLessThan(2600)
    expect(above.time).toEqual(expect.any(Number))
  }, 30_000)

  it('compares the previous close with the 5-, 20- and 60-day averages', async () => {
    for (const period of [5, 60]) {
      const values = [`price${period}MaResult`]
      const [above, below] = await Promise.all([
        fetchYahooScreenerCount([{ id: 'priceMaUp', values }]),
        fetchYahooScreenerCount([{ id: 'priceMaDown', values }]),
      ])
      expect(above.count + below.count).toBeGreaterThan(1500)
      expect(above.count + below.count).toBeLessThan(2600)
      // services/market-overview dates the counts the previous trading day because of this field.
      expect(above.fields).toMatchObject({ price1D: '股價(前一日)' })
    }
  }, 30_000)
})

describe('CMoney groups page', () => {
  it('still carries every group with members and index changes in its Nuxt state', async () => {
    const groups = await fetchCmoneyGroups()
    const of = (kind: string) => groups.filter((g) => g.kind === kind)
    expect(of('concept').length).toBeGreaterThan(140)
    expect(of('industry').length).toBeGreaterThan(70)
    expect(of('concept').filter((g) => g.change?.day != null).length).toBeGreaterThan(140)
    // relativeIncrease is still the day's change less TAIEX's: one implied market move.
    const implied = new Set(
      groups.flatMap((g) => (g.marketChange === null ? [] : [g.marketChange.toFixed(4)])),
    )
    expect(implied.size).toBe(1)
  }, 30_000)
})

const daysAgo = (n: number) => taipeiDate(new Date(Date.now() - n * 86_400_000))
const stockCount = (day: MarketDay | null) => day?.codes.filter(isCommonStockCode).length ?? 0
const sheetStocks = (sheet: MarketSheet | null) =>
  sheet?.codes.filter(isCommonStockCode).length ?? 0
async function latestDay(fetchDay: typeof fetchTwseMarketDay): Promise<MarketDay | null> {
  for (let n = 1; n < 15; n++) {
    const day = await fetchDay(daysAgo(n))
    if (day) return day
  }
  return null
}

describe('whole-market closes and price adjustments (data-sources §19)', () => {
  it('answers a recent day with every stock, and the first day each report has', async () => {
    const [tse, otc, firstTse, firstOtc] = await Promise.all([
      latestDay(fetchTwseMarketDay),
      latestDay(fetchTpexMarketDay),
      fetchTwseMarketDay(TWSE_MARKET_DAYS_FROM),
      fetchTpexMarketDay(TPEX_MARKET_DAYS_FROM),
    ])
    expect(stockCount(tse)).toBeGreaterThan(1000)
    expect(stockCount(otc)).toBeGreaterThan(800)
    expect(stockCount(firstTse)).toBeGreaterThan(700)
    expect(stockCount(firstOtc)).toBeGreaterThan(400)
    expect(tse!.close[tse!.codes.indexOf('2330')]).toBeGreaterThan(0)
  }, 60_000)

  it('has what institutions bought and foreigners hold of a recent day (data-sources §20)', async () => {
    const [tse, otc] = await Promise.all([
      latestDay(fetchTwseMarketDay),
      latestDay(fetchTpexMarketDay),
    ])
    const [bought, held, otcBought, otcHeld] = await Promise.all([
      fetchTwseInstitutional(tse!.date),
      fetchTwseOwnership(tse!.date),
      fetchTpexInstitutional(otc!.date),
      fetchTpexOwnership(otc!.date),
    ])
    expect(sheetStocks(bought)).toBeGreaterThan(800)
    expect(sheetStocks(otcBought)).toBeGreaterThan(400)
    expect(sheetStocks(held)).toBeGreaterThan(1000)
    expect(sheetStocks(otcHeld)).toBeGreaterThan(800)
    const ratio = held!.columns.foreign![held!.codes.indexOf('2330')]
    expect(ratio).toBeGreaterThan(0.5)
    expect(ratio).toBeLessThan(1)
  }, 60_000)

  it('has margin and day trades by stock, as Yahoo has the margin of one', async () => {
    // Not the latest day: these come out in the evening.
    const [listed] = await fetchYahooMarginHistory('tse:2330', 5)
    const { date, margin, short, offset } = listed!
    const [open, traded, otcOpen, otcTraded] = await Promise.all([
      fetchTwseMargin(date),
      fetchTwseDayTrades(date),
      fetchTpexMargin(date),
      fetchTpexDayTrades(date),
    ])
    expect(sheetStocks(open)).toBeGreaterThan(900)
    expect(sheetStocks(otcOpen)).toBeGreaterThan(600)
    expect(sheetStocks(traded)).toBeGreaterThan(800)
    expect(sheetStocks(otcTraded)).toBeGreaterThan(600)
    const at = open!.codes.indexOf('2330')
    const own = Object.fromEntries(Object.entries(open!.columns).map(([k, v]) => [k, v[at]]))
    expect(own).toMatchObject({ balance: margin.balance, short: short.balance, offset })
    expect(traded!.columns.shares![traded!.codes.indexOf('2330')]).toBeGreaterThan(0)
  }, 60_000)

  it('has half a year of adjustments, asked for at once', async () => {
    const span = { from: daysAgo(180), to: daysAgo(1) }
    const [tse, otc] = await Promise.all([fetchTwseAdjustments(span), fetchTpexAdjustments(span)])
    // Ex-dividends alone run to hundreds a year on each exchange.
    expect(tse.length).toBeGreaterThan(200)
    expect(otc.length).toBeGreaterThan(150)
    for (const event of [...tse, ...otc]) {
      expect(event.date >= span.from && event.date <= span.to).toBe(true)
    }
  }, 150_000)

  it('has the reductions and splits of all the years there are', async () => {
    const span = { from: '2000-01-01', to: daysAgo(1) }
    const [tse, otc] = await Promise.all([fetchTwseShareChanges(span), fetchTpexShareChanges(span)])
    expect(tse).toContainEqual({ code: '2412', date: '2011-01-25', before: 73.1, reference: 88.87 })
    // 0050's split, and a par value change that is missing when asked for from too early a year.
    expect(tse.find(({ code, date }) => code === '0050' && date === '2025-06-18')).toBeDefined()
    expect(otc).toContainEqual({ code: '6548', date: '2019-09-09', before: 312, reference: 31.2 })
    expect(otc.find(({ date }) => date === '2013-01-16')).toBeDefined()
  }, 90_000)
})

it("both exchanges' closes state each change, and none on an ex-dividend day", async () => {
  // 2026-12-23: 可成 (2474) and 永豐10年A公司債 (00836B) went ex-dividend.
  const [twse, tpex] = await Promise.all([
    fetchTwseDayChanges('2026-12-23'),
    fetchTpexDayChanges('2026-12-23'),
  ])
  expect(twse!.get('2330')).toMatchObject({ close: 2065, change: -80 })
  expect(twse!.get('2474')).toMatchObject({ close: 190, change: null })
  expect(tpex!.get('3324')).toMatchObject({ close: 759, change: -83 })
  expect(tpex!.get('00836B')).toMatchObject({ close: 27.9, change: null })
})
