import { QUOTE_FETCHERS, quoteSourceOf, type QuoteSource } from '@tickside/core/data/sources/quotes'
import { fetchTpexDirectory } from '@tickside/core/data/sources/tpex/mainboard-quotes'
import { fetchTwseDirectory } from '@tickside/core/data/sources/twse/stock-day-all'
import { fetchTwseHolidays } from '@tickside/core/data/sources/twse/holiday-schedule'
import { searchYahooUs } from '@tickside/core/data/sources/yahoo/autocomplete'
import { fetchYahooCandles } from '@tickside/core/data/sources/yahoo/chart'
import { fetchYahooRanking } from '@tickside/core/data/sources/yahoo/rank'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { STATIC_ENTRIES, type DirectoryEntry } from '@tickside/core/domain/directory'
import type { InstrumentId, Venue } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import type { Ranking, RankingKind } from '@tickside/core/domain/ranking'
import { nyseHolidays } from '@tickside/core/domain/us-holidays'

/**
 * What the tools need from `@tickside/core`, behind one interface so tests can substitute data.
 * Every call reaches upstream through core's sources, which validate and rate-limit (one budget
 * per process: ADR 0012).
 */
export interface MarketData {
  quotes(ids: readonly InstrumentId[]): Promise<QuoteBatch>
  candles(id: InstrumentId, period: CandlePeriod): Promise<Candle[]>
  ranking(kind: RankingKind, market: 'tse' | 'otc'): Promise<Ranking>
  /** Taiwan stocks, ETFs, indices, futures and headline US indices; cached for hours. */
  directory(): Promise<readonly DirectoryEntry[]>
  searchUs(query: string): Promise<DirectoryEntry[]>
  /** Holidays of this and next year for the venue; Taiwan weekdays count as open if TWSE fails. */
  holidays(venue: Venue, year: number): Promise<HolidayCalendar>
}

export interface QuoteBatch {
  quotes: Partial<Record<InstrumentId, Quote>>
  /** Ids whose source failed, with the reason; a failing source does not hide the others. */
  failed: { ids: InstrumentId[]; reason: string }[]
}

const HOUR = 60 * 60_000

/** A value fetched at most once per `ttlMs`; a failed fetch is not cached. */
function cached<T>(ttlMs: number, load: () => Promise<T>): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null
  return () => {
    if (!entry || Date.now() - entry.at > ttlMs) {
      const value = load()
      entry = { at: Date.now(), value }
      value.catch(() => (entry = null))
    }
    return entry.value
  }
}

/** SourceError messages already read `[source] kind: detail`. */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function liveMarketData(): MarketData {
  const directory = cached(12 * HOUR, async () => {
    const lists = await Promise.allSettled([fetchTwseDirectory(), fetchTpexDirectory()])
    return [...STATIC_ENTRIES, ...lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))]
  })
  const twHolidays = new Map<number, () => Promise<HolidayCalendar>>()

  return {
    async quotes(ids) {
      const groups = new Map<QuoteSource, InstrumentId[]>()
      for (const id of new Set(ids)) {
        const source = quoteSourceOf(id)
        groups.set(source, [...(groups.get(source) ?? []), id])
      }
      const batch: QuoteBatch = { quotes: {}, failed: [] }
      await Promise.all(
        [...groups].map(async ([source, group]) => {
          try {
            Object.assign(batch.quotes, await QUOTE_FETCHERS[source](group))
          } catch (error) {
            batch.failed.push({ ids: group, reason: describeError(error) })
          }
        }),
      )
      return batch
    },
    async candles(id, period) {
      return (await fetchYahooCandles([id], period))[id] ?? []
    },
    ranking: (kind, market) => fetchYahooRanking(kind, market),
    directory,
    searchUs: (query) => searchYahooUs(query),
    async holidays(venue, year) {
      if (venue === 'us') return new Set([...nyseHolidays(year), ...nyseHolidays(year + 1)])
      let load = twHolidays.get(year)
      if (!load) {
        load = cached(24 * HOUR, async () => {
          const [current, next] = await Promise.all([
            fetchTwseHolidays(year),
            fetchTwseHolidays(year + 1).catch(() => []),
          ])
          return new Set([...current, ...next])
        })
        twHolidays.set(year, load)
      }
      return load().catch(() => new Set<string>())
    },
  }
}
