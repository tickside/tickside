import { fetchTdccDistribution } from '@tickside/core/data/sources/tdcc/distribution'
import { searchYahooUs } from '@tickside/core/data/sources/yahoo/autocomplete'
import { fetchYahooRanking } from '@tickside/core/data/sources/yahoo/rank'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { STATIC_ENTRIES, type DirectoryEntry } from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId, type Venue } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import type { Ranking, RankingKind } from '@tickside/core/domain/ranking'
import { fetchTaiwanHolidays, usHolidayCalendar } from '@tickside/core/services/calendars'
import { fetchCandles } from '@tickside/core/services/candles'
import { fetchTaiwanDirectory, type TaiwanDirectory } from '@tickside/core/services/directory'
import { fetchMarketOverview, type MarketOverview } from '@tickside/core/services/market-overview'
import { fetchQuoteBatch, type QuoteBatch } from '@tickside/core/services/quotes'
import { fetchStockChips, type StockChips } from '@tickside/core/services/stock-chips'

/**
 * What the tools need from `@tickside/core`, behind one interface so tests can substitute data.
 * Every call reaches upstream through core's sources, which validate and rate-limit (one budget
 * per process: ADR 0012).
 */
export interface MarketData {
  quotes(ids: readonly InstrumentId[]): Promise<QuoteBatch>
  overview(): Promise<MarketOverview>
  stockChips(id: InstrumentId, days: number): Promise<StockChips>
  candles(id: InstrumentId, period: CandlePeriod): Promise<Candle[]>
  ranking(kind: RankingKind, market: 'tse' | 'otc'): Promise<Ranking>
  /** Taiwan stocks, ETFs, indices, futures and headline US indices; cached for hours. */
  directory(): Promise<readonly DirectoryEntry[]>
  searchUs(query: string): Promise<DirectoryEntry[]>
  /** Holidays of this and next year for the venue; Taiwan weekdays count as open if TWSE fails. */
  holidays(venue: Venue, year: number): Promise<HolidayCalendar>
}

export type { QuoteBatch }

const HOUR = 60 * 60_000
const DEGRADED_TTL = 5 * 60_000

/**
 * A value fetched at most once per TTL; a failed fetch is not cached. The TTL may depend on the
 * value, so a degraded result is kept only briefly.
 */
function cached<T>(ttl: number | ((value: T) => number), load: () => Promise<T>): () => Promise<T> {
  let entry: { at: number; ttlMs: number; value: Promise<T> } | null = null
  return () => {
    if (!entry || Date.now() - entry.at > entry.ttlMs) {
      const value = load()
      const current = { at: Date.now(), ttlMs: typeof ttl === 'number' ? ttl : 0, value }
      entry = current
      value.then(
        (v) => {
          if (typeof ttl === 'function') current.ttlMs = ttl(v)
        },
        () => {
          if (entry === current) entry = null
        },
      )
    }
    return entry.value
  }
}

/** SourceError messages already read `[source] kind: detail`. */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function liveMarketData(): MarketData {
  // Search keeps working on venue:code ids and the static entries if both exchanges fail.
  // A list missing an exchange (or only the static entries) is retried after a few minutes.
  const directory = cached(
    (result: TaiwanDirectory) => (result.missing.length > 0 ? DEGRADED_TTL : 12 * HOUR),
    () =>
      fetchTaiwanDirectory().catch((): TaiwanDirectory => ({
        entries: [...STATIC_ENTRIES],
        missing: ['twse', 'tpex'],
      })),
  )
  const twHolidays = new Map<number, () => Promise<HolidayCalendar>>()
  // TDCC publishes one 2.4 MB file a week; keep it for half a day.
  const shareholderTable = cached(12 * HOUR, () => fetchTdccDistribution())

  async function holidays(venue: Venue, year: number): Promise<HolidayCalendar> {
    if (venue === 'us') return usHolidayCalendar(year)
    let load = twHolidays.get(year)
    if (!load) {
      load = cached(24 * HOUR, async () => new Set(await fetchTaiwanHolidays(year)))
      twHolidays.set(year, load)
    }
    return load().catch(() => new Set<string>())
  }

  return {
    quotes: (ids) => fetchQuoteBatch(ids),
    overview: () => fetchMarketOverview(),
    stockChips: (id, days) => fetchStockChips(id, days, { shareholderTable }),
    async candles(id, period) {
      // Night bars may come from last year's sessions in early January.
      const year = new Date().getFullYear()
      const futuresHolidays =
        venueOf(id) === 'fut'
          ? new Set([...(await holidays('fut', year - 1)), ...(await holidays('fut', year))])
          : undefined
      return (await fetchCandles([id], period, { futuresHolidays }))[id] ?? []
    },
    ranking: (kind, market) => fetchYahooRanking(kind, market),
    directory: async () => (await directory()).entries,
    searchUs: (query) => searchYahooUs(query),
    holidays,
  }
}
