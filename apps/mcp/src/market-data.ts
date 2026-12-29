import { fetchTdccDistribution } from '@tickside/core/data/sources/tdcc/distribution'
import { searchYahooUs } from '@tickside/core/data/sources/yahoo/autocomplete'
import { fetchYahooRanking, type RankingWindow } from '@tickside/core/data/sources/yahoo/rank'
import {
  fetchYahooGroupConstituents,
  fetchYahooSectorConstituents,
  fetchYahooConceptsOf,
  fetchYahooTopConcepts,
  type ConceptsOf,
  type GroupChange,
} from '@tickside/core/data/sources/yahoo/sectors'
import type { Quote } from '@tickside/core/domain/quote'
import type { Sector } from '@tickside/core/domain/sectors'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { STATIC_ENTRIES, type DirectoryEntry } from '@tickside/core/domain/directory'
import { venueOf, type InstrumentId, type Venue } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import type { Ranking, RankingKind, RankingMarket } from '@tickside/core/domain/ranking'
import { fetchTwseHolidays } from '@tickside/core/data/sources/twse/holiday-schedule'
import type { DayChanges, ListingVenue, PriceAdjustment } from '@tickside/core/domain/market-day'
import type { ScaleSources } from '@tickside/core/compute/price-scale'
import { fetchScaleSources, fetchShareChanges } from '@tickside/core/services/price-scale'
import { fetchDayChanges } from '@tickside/core/services/market-days'
import { usHolidayCalendar } from '@tickside/core/services/calendars'
import { fetchCandles } from '@tickside/core/services/candles'
import {
  fetchDerivativesPositioning,
  fetchOptionsStructure,
  fetchPutCallHistory,
  type DerivativesPositioning,
  type OptionsStructure,
  type PutCallHistory,
} from '@tickside/core/services/derivatives'
import {
  fetchInstitutionalHistory,
  isFinalReport,
  type InstitutionalHistoryPage,
  type ListingMarket,
} from '@tickside/core/services/institutional-totals'
import { periodBounds, type ReportPeriod } from '@tickside/core/domain/report-periods'
import { taipeiDate } from '@tickside/core/domain/market'
import { nextTaiwanTradingDate, previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import type { FuturesCommodity } from '@tickside/core/data/sources/taifex/downloads'
import { fetchTaiwanDirectory, type TaiwanDirectory } from '@tickside/core/services/directory'
import { fetchConceptRanking, type ConceptRanking } from '@tickside/core/services/concept-ranking'
import {
  fetchDatedCmoneyGroups,
  type DatedCmoneyGroups,
} from '@tickside/core/services/cmoney-groups'
import { fetchMarketOverview, type MarketOverview } from '@tickside/core/services/market-overview'
import { fetchQuoteBatch, type QuoteBatch } from '@tickside/core/services/quotes'
import { fetchStockChips, type StockChips } from '@tickside/core/services/stock-chips'
import {
  fetchFundamentals,
  type FundamentalPart,
  type Fundamentals,
} from '@tickside/core/services/fundamentals'
import {
  fetchDistributionHistory,
  fetchMajorHolderHistory,
  type DistributionHistoryPage,
  type MajorHolderPage,
} from '@tickside/core/services/shareholders'
import { createTdccQuerySession } from '@tickside/core/data/sources/tdcc/query'
import { fetchTradingNotices, type TradingNotices } from '@tickside/core/services/trading-notices'
import {
  fetchTradeSnapshots,
  fetchVolumeProfiles,
  type TradeSnapshotRun,
  type VolumeProfiles,
} from '@tickside/core/services/trade-detail'

/**
 * What the tools need from `@tickside/core`, behind one interface so tests can substitute data.
 * Every call reaches upstream through core's sources, which validate and rate-limit (one budget
 * per process: ADR 0012).
 */
export interface MarketData {
  quotes(ids: readonly InstrumentId[]): Promise<QuoteBatch>
  /** `holidays` (Taiwan) dates the moving-average counts; without it the date is unconfirmed. */
  overview(holidays: HolidayCalendar | undefined): Promise<MarketOverview>
  stockChips(id: InstrumentId, days: number): Promise<StockChips>
  /** Yahoo's company history: revenue, EPS, dividends, events, P/E river. */
  fundamentals(id: InstrumentId, parts: readonly FundamentalPart[]): Promise<Fundamentals>
  /** Yahoo's volume at price: today's (live) and the last quarter's; not cached. */
  volumeProfiles(id: InstrumentId): Promise<VolumeProfiles>
  /** Yahoo's 5-second snapshots, `count` from `offset` rows back (0: the latest); not cached. */
  tradeSnapshots(id: InstrumentId, count: number, offset: number): Promise<TradeSnapshotRun>
  derivatives(commodity: FuturesCommodity, days: number): Promise<DerivativesPositioning>
  /** TXO structure for `date`, or the latest day TAIFEX has; about 600 KB per day fetched. */
  optionsStructure(date?: string): Promise<OptionsStructure | null>
  /** Institutional totals per day, week or month, newest first, `count` periods from `latest`. */
  institutionalHistory(
    market: ListingMarket,
    period: ReportPeriod,
    latest: string | undefined,
    count: number,
  ): Promise<InstitutionalHistoryPage>
  /** TXO put/call ratios for `days` calendar days ending at `to` (default today). */
  putCallHistory(to: string | undefined, days: number): Promise<PutCallHistory>
  /** Yahoo's weekly major holders and holding ratios for two years ending at `to`. */
  majorHolders(id: InstrumentId, to: string | undefined): Promise<MajorHolderPage>
  /** TDCC's full weekly distribution, `count` weeks back from the week of `latest`. */
  distributionHistory(
    id: InstrumentId,
    latest: string | undefined,
    count: number,
  ): Promise<DistributionHistoryPage>
  candles(id: InstrumentId, period: CandlePeriod): Promise<Candle[]>
  /**
   * What a listed stock's prices are adjusted by (還原權息); `null` for what has none. `long`: back
   * to the first reduction there is a report of, some 12 seconds for TPEx, else two years. Cached.
   */
  scaleSources(id: InstrumentId, long: boolean): Promise<ScaleSources | null>
  ranking(kind: RankingKind, market: RankingMarket, window: RankingWindow): Promise<Ranking>
  /** Live quotes of a sector's members (one request per 30); not cached. */
  sectorConstituents(sector: Sector): Promise<Quote[]>
  /** Live quotes of a concept's, business group's or electronics industry's members; not cached. */
  groupConstituents(group: StockGroup): Promise<Quote[]>
  /** Every security's close and change on a past day; `null` when the exchange has none for it. */
  dayChanges(venue: ListingVenue, date: string): Promise<DayChanges | null>
  /** Yahoo's five concepts with the best change today. */
  topConcepts(): Promise<GroupChange[]>
  conceptsOf(id: InstrumentId): Promise<ConceptsOf>
  /** Every Yahoo concept's change today and over 20 sessions (41 requests, ~15 s); cached briefly. */
  conceptRanking(): Promise<ConceptRanking>
  /** CMoney's groups (one ~1 MB page) dated by TAIEX; cached for half an hour. */
  cmoneyGroups(): Promise<DatedCmoneyGroups>
  /** Both exchanges' attention and disposition lists for today (Taipei). */
  tradingNotices(): Promise<TradingNotices>
  /** Taiwan stocks, ETFs, indices, futures and headline US indices; cached for hours. */
  directory(): Promise<readonly DirectoryEntry[]>
  /** The exchanges whose lists the directory is missing (`twse`, `tpex`); empty when complete. */
  directoryGaps(): Promise<readonly string[]>
  searchUs(query: string): Promise<DirectoryEntry[]>
  /**
   * Holidays of `year` for the venue. This year's also has those around the turn of the year, enough
   * for the trading days before and after today. Taiwan weekdays count as open if TWSE fails.
   */
  holidays(venue: Venue, year: number): Promise<HolidayCalendar>
}

export type {
  ConceptsOf,
  GroupChange,
  QuoteBatch,
  TradeSnapshotRun,
  TradingNotices,
  VolumeProfiles,
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DEGRADED_TTL = 5 * 60_000
const yearOf = (date: string) => Number(date.slice(0, 4))

/**
 * A value fetched at most once per TTL; a failed fetch is not cached. The TTL may depend on the
 * value, so a degraded result is kept only briefly.
 */
type FinalPage = InstitutionalHistoryPage & { final: boolean }

export function cached<T>(
  ttl: number | ((value: T) => number),
  load: () => Promise<T>,
): () => Promise<T> {
  let entry: { at: number; ttlMs: number; value: Promise<T> } | null = null
  return () => {
    if (!entry || Date.now() - entry.at > entry.ttlMs) {
      const value = load()
      // Shared while in flight: a TTL that depends on the value is known only when it arrives.
      const current = { at: Date.now(), ttlMs: typeof ttl === 'number' ? ttl : Infinity, value }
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

/** The value stored under `key`, made on first use. */
function memo<T>(map: Map<string, T>, key: string, make: () => T): T {
  let value = map.get(key)
  if (value === undefined) {
    value = make()
    map.set(key, value)
  }
  return value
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
  const twHolidays = new Map<number, () => Promise<readonly string[] | null>>()
  const dayChangePages = new Map<string, () => Promise<DayChanges | null>>()
  // TAIFEX downloads: post-close data, but today's arrives in the afternoon; keep it briefly.
  const derivatives = new Map<string, () => Promise<DerivativesPositioning>>()
  const scalePages = new Map<string, () => Promise<ScaleSources | null>>()
  const shareChanges = new Map<string, () => Promise<PriceAdjustment[]>>()
  const options = new Map<string, () => Promise<OptionsStructure | null>>()
  const fundamentalPages = new Map<string, () => Promise<Fundamentals>>()
  const institutionalPages = new Map<string, () => Promise<InstitutionalHistoryPage>>()
  const putCallPages = new Map<string, () => Promise<PutCallHistory>>()
  // Weekly data, published once a week: half a day is fresh enough.
  const majorHolderPages = new Map<string, () => Promise<MajorHolderPage>>()
  const distributionPages = new Map<string, () => Promise<DistributionHistoryPage>>()
  // One TDCC session for the process: its requests must run one after another anyway.
  const tdcc = createTdccQuerySession()
  // Put/call days before today never change; a span reaching today may still gain its day.
  const settledTtl = (to: string | undefined) =>
    to !== undefined && to < taipeiDate(new Date()) ? 24 * HOUR : 10 * MINUTE
  // Announced once a day after the close (data-sources §14); keyed by Taipei date, so a new day
  // asks again. Half an hour catches the evening's announcements without asking all day.
  const noticePages = new Map<string, () => Promise<TradingNotices>>()
  // Live during the session; a minute spares a follow-up question the 41 requests.
  const conceptRanking = cached(MINUTE, () => fetchConceptRanking())
  // One page a day after the close (data-sources §18); an undated answer is asked again sooner.
  const cmoneyGroups = cached(
    (result: DatedCmoneyGroups) => (result.date === null ? DEGRADED_TTL : 30 * MINUTE),
    () => fetchDatedCmoneyGroups(),
  )
  // TDCC publishes one 2.4 MB file a week; keep it for half a day.
  const shareholderTable = cached(12 * HOUR, () => fetchTdccDistribution())

  /**
   * One year of TWSE's schedule, one request a day. Asked for by year, never two years at once: a
   * new process would otherwise spend its turns at the exchange (four per ten seconds) on asking
   * for the same year twice, and keep the first answer waiting for ten seconds.
   */
  const twYear = (year: number) => {
    let load = twHolidays.get(year)
    if (!load) {
      // A failure (`null`) is kept for a few minutes: event subscriptions ask on every check.
      load = cached(
        (dates: readonly string[] | null) => (dates ? 24 * HOUR : DEGRADED_TTL),
        () => fetchTwseHolidays(year).catch(() => null),
      )
      twHolidays.set(year, load)
    }
    return load()
  }

  async function holidays(venue: Venue, year: number): Promise<HolidayCalendar> {
    if (venue === 'us') return usHolidayCalendar(year)
    const dates = await twYear(year)
    if (!dates) return new Set<string>()
    const calendar = new Set(dates)
    const today = taipeiDate(new Date())
    if (year !== yearOf(today)) return calendar
    // The trading days either side of today may be in another year, whose closures (12/31 when New
    // Year's Day is a Saturday) only its own schedule has. Asked for on those few days only.
    const others = [
      previousTaiwanTradingDate(today, calendar),
      nextTaiwanTradingDate(today, calendar),
    ].map(yearOf)
    for (const other of others) {
      if (other !== year) for (const date of (await twYear(other)) ?? []) calendar.add(date)
    }
    return calendar
  }

  return {
    // Node needs no host permission; views show the price as extendedHours (ADR 0016).
    quotes: (ids) => fetchQuoteBatch(ids, undefined, { extendedHours: true }),
    overview: (taiwanHolidays) => fetchMarketOverview({ holidays: taiwanHolidays }),
    stockChips: (id, days) => fetchStockChips(id, days, { shareholderTable }),
    // Changes at most daily (revenue by the 10th, EPS quarterly); a failed part is kept briefly.
    fundamentals: (id, parts) =>
      memo(fundamentalPages, `${id}:${parts.join(',')}`, () =>
        cached(
          (result: Fundamentals) =>
            Object.values(result).every((part) => part.ok) ? 6 * HOUR : DEGRADED_TTL,
          () => fetchFundamentals(id, parts),
        ),
      )(),
    // Both move with every trade during the session, like quotes.
    volumeProfiles: (id) => fetchVolumeProfiles(id),
    tradeSnapshots: (id, count, offset) => fetchTradeSnapshots(id, { count, offset }),
    derivatives: (commodity, days) =>
      memo(derivatives, `${commodity}:${days}`, () =>
        cached(10 * MINUTE, () => fetchDerivativesPositioning({ commodity, days })),
      )(),
    institutionalHistory: (market, period, latest, count) =>
      memo(institutionalPages, `${market}:${period}:${latest ?? 'latest'}:${count}`, () =>
        cached(
          // A day only when the page cannot change: its newest period has ended, no period came
          // back empty (not yet out, or answered for another period), and every report is final
          // (TWSE's weeks and months can lag the daily report after they end; isFinalReport).
          (page: FinalPage) => (page.final ? 24 * HOUR : 10 * MINUTE),
          async (): Promise<FinalPage> => {
            // Days and weeks are anchored on trading days. The calendar covers the years the
            // page most likely spans: an unknown holiday costs one empty request for a day, or
            // the week, since TWSE answers a week only for its first trading day. Each year's
            // calendar is cached, so it costs requests once a day. Months go without; a month
            // ending on a holiday is then merely not taken as final.
            let calendar: Set<string> | undefined
            if (period !== 'm') {
              const newest = latest ?? taipeiDate(new Date())
              const year = yearOf(newest)
              // A week may end in the next year.
              const last = yearOf(periodBounds(period, newest).to)
              calendar = new Set([
                ...(await holidays('tse', year - 1)),
                ...(await holidays('tse', year)),
                ...(last > year ? await holidays('tse', last) : []),
              ])
            }
            const page = await fetchInstitutionalHistory(market, period, {
              latest,
              count,
              holidays: calendar,
            })
            const final =
              latest !== undefined &&
              periodBounds(period, latest).to < taipeiDate(new Date()) &&
              (page.reports.length === count || page.next === null) &&
              page.reports.every((r) => isFinalReport(r, { holidays: calendar }))
            return { ...page, final }
          },
        ),
      )(),
    putCallHistory: (to, days) =>
      memo(putCallPages, `${to ?? 'latest'}:${days}`, () =>
        cached(settledTtl(to), () => fetchPutCallHistory({ to, days })),
      )(),
    majorHolders: (id, to) =>
      memo(majorHolderPages, `${id}:${to ?? 'latest'}`, () =>
        cached(12 * HOUR, () => fetchMajorHolderHistory(id, { to })),
      )(),
    distributionHistory: (id, latest, count) =>
      memo(distributionPages, `${id}:${latest ?? 'latest'}:${count}`, () =>
        cached(12 * HOUR, () => fetchDistributionHistory(id, tdcc, { latest, count })),
      )(),
    optionsStructure: (date) =>
      memo(options, date ?? 'latest', () =>
        cached(
          (structure: OptionsStructure | null) => (structure ? 30 * MINUTE : DEGRADED_TTL),
          () => fetchOptionsStructure(date ? { date } : {}),
        ),
      )(),
    async candles(id, period) {
      // Night bars may come from last year's sessions in early January.
      const year = new Date().getFullYear()
      const futuresHolidays =
        venueOf(id) === 'fut'
          ? new Set([...(await holidays('fut', year - 1)), ...(await holidays('fut', year))])
          : undefined
      return (await fetchCandles([id], period, { futuresHolidays }))[id] ?? []
    },
    scaleSources: (id, long) => {
      const today = taipeiDate(new Date())
      const from = long ? undefined : `${yearOf(today) - 2}-01-01`
      const sharesOf = (venue: ListingVenue) =>
        memo(shareChanges, `${venue}:${from ?? 'all'}`, () =>
          cached(12 * HOUR, () => fetchShareChanges(venue, { from })),
        )()
      return memo(scalePages, `${id}:${today}:${from ?? 'all'}`, () =>
        cached(12 * HOUR, () => fetchScaleSources(id, sharesOf)),
      )()
    },
    async tradingNotices() {
      const at = new Date()
      const date = taipeiDate(at)
      const calendar = await holidays('tse', yearOf(date))
      return memo(noticePages, date, () =>
        cached(
          (notices: TradingNotices) => (notices.failed.length > 0 ? DEGRADED_TTL : 30 * MINUTE),
          () => fetchTradingNotices(at, calendar),
        ),
      )()
    },
    ranking: (kind, market, window) => fetchYahooRanking(kind, market, window),
    sectorConstituents: (sector) => fetchYahooSectorConstituents(sector),
    groupConstituents: (group) => fetchYahooGroupConstituents(group),
    // A past day's closes do not change; one the exchange has nothing for yet is asked again soon.
    dayChanges: (venue, date) =>
      memo(dayChangePages, `${venue}:${date}`, () =>
        cached(
          (day: DayChanges | null) => (day ? 24 * HOUR : DEGRADED_TTL),
          () => fetchDayChanges(venue, date),
        ),
      )(),
    topConcepts: () => fetchYahooTopConcepts(),
    conceptsOf: (id) => fetchYahooConceptsOf(id),
    conceptRanking,
    cmoneyGroups,
    directory: async () => (await directory()).entries,
    directoryGaps: async () => (await directory()).missing,
    searchUs: (query) => searchYahooUs(query),
    holidays,
  }
}
