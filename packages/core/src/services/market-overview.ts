import { fetchTaifexInstitutionalFutures } from '../data/sources/taifex/institutional-futures'
import { fetchTaifexPutCallRatio } from '../data/sources/taifex/put-call-ratio'
import { fetchYahooScreenerCount } from '../data/sources/yahoo/screener'
import { fetchYahooQuoteExtras } from '../data/sources/yahoo/stock-list'
import type { FuturesInstitutional, InstitutionalTotals, PutCallRatio } from '../domain/chips'
import type { QuoteExtras } from '../domain/fundamentals'
import {
  NASDAQ,
  SOX,
  SP500,
  TAIEX,
  TPEX_INDEX,
  TX_NEAR,
  type InstrumentId,
} from '../domain/instrument'
import { zonedClock, type HolidayCalendar } from '../domain/market'
import { isTaiwanTradingDate, previousTaiwanTradingDate } from '../domain/publication'
import { fetchLatestInstitutionalTotals } from './institutional-totals'
import { settle, type Part } from './part'
import { fetchQuoteBatch, type QuoteBatch } from './quotes'

export const VIX: InstrumentId = 'us:^VIX'
export const OVERVIEW_TW: readonly InstrumentId[] = [TAIEX, TPEX_INDEX, TX_NEAR]
export const OVERVIEW_GLOBAL: readonly InstrumentId[] = [SOX, NASDAQ, SP500, VIX]
/** TAIFEX's name for the TAIEX futures contract (TX). */
export const TX_CONTRACT = '臺股期貨'

/**
 * Listed and OTC stocks at a new high or low today (Yahoo's screener, data-sources §17): the
 * screener has 20-, 60- and 240-day highs but only the 240-day low. Counted during the session;
 * `time` is the oldest of the four results, which Yahoo caches separately.
 */
export interface HighLowCounts {
  high20: number
  high60: number
  high240: number
  low240: number
  time: number | null
}

/** Four screener requests, one per count. */
export async function fetchHighLowCounts(signal?: AbortSignal): Promise<HighLowCounts> {
  const count = (id: string, value: string) =>
    fetchYahooScreenerCount([{ id, values: [value] }], signal)
  const [high20, high60, high240, low240] = await Promise.all([
    count('highestPrice', 'highestPriceIn20Days'),
    count('highestPrice', 'highestPriceIn60Days'),
    count('highestPrice', 'highestPriceIn240Days'),
    count('lowestPrice', 'lowestPriceIn240Days'),
  ])
  const times = [high20, high60, high240, low240].flatMap((c) => (c.time === null ? [] : [c.time]))
  return {
    high20: high20.count,
    high60: high60.count,
    high240: high240.count,
    low240: low240.count,
    time: times.length > 0 ? Math.min(...times) : null,
  }
}

/** The moving averages Yahoo's screener can compare against: it has no others. */
export const MA_BREADTH_PERIODS = [5, 20, 60] as const
export type MaBreadthPeriod = (typeof MA_BREADTH_PERIODS)[number]

/**
 * How many listed and OTC stocks closed above or below their 5-, 20- and 60-day moving averages
 * (Yahoo's screener, about 2,000 stocks, data-sources §17). The screener compares the previous
 * trading day's close, so the counts describe `date`, not today, and do not move in the session.
 * Above plus below is not the same for every line: a stock with too short a history, or sitting
 * on its average, is in neither.
 */
export interface MaBreadth {
  /** The trading day whose close the counts compare (by {@link maBreadthDate}). */
  date: string
  /**
   * Whether `date` is known to be right: fetched on a trading day in the hours the counts were
   * seen to hold still ({@link MA_DATE_VERIFIED}), the criteria still say they compare
   * 股價(前一日), and the holiday calendar was given. Otherwise `date` is the rule's guess: fine
   * to show as such, not to keep as that day's record.
   */
  dateConfirmed: boolean
  lines: { period: MaBreadthPeriod; above: number; below: number }[]
  /**
   * Oldest of the six result times, which Yahoo caches separately; `null` when none came. Not a
   * data date: Yahoo swaps in a new close without changing it (data-sources §17).
   */
  time: number | null
}

/**
 * Taipei minutes of a trading day in which the counts held still, describing the previous
 * session's close: 09:08–14:45 on 2026-12-15 (and 14:39–14:55 on 12-14). From about 15:00 Yahoo
 * moves them to the day's own close, server by server and with wild values on the way, until
 * about 22:00 (12-14; 12-15 started at 15:15), keeping the old result times (data-sources §17).
 */
export const MA_DATE_VERIFIED = { from: 9 * 60, to: 14 * 60 + 30 } as const

/** From this Taipei minute of a trading day the counts were the day's own close (12-14 night). */
const MA_SETTLED_FOR_TODAY = 22 * 60

/**
 * The session whose close a count fetched at `now` describes, by the Taipei time of the fetch
 * (the result times are no guide): the session before today until 22:00 of a trading day, today
 * from then on; on a closed day, the last session. Only the hours in {@link MA_DATE_VERIFIED} are
 * known to be right; 15:00–22:00 the counts are in the middle of switching.
 */
export function maBreadthDate(now: Date, holidays?: HolidayCalendar): string {
  const { date, minutes } = zonedClock(now, 'Asia/Taipei')
  if (isTaiwanTradingDate(date, holidays) && minutes >= MA_SETTLED_FOR_TODAY) return date
  return previousTaiwanTradingDate(date, holidays)
}

const PREVIOUS_CLOSE_LABEL = '股價(前一日)'

/** Six screener requests: above and below each line. */
export async function fetchMaBreadth({
  signal,
  holidays,
  now = new Date(),
}: { signal?: AbortSignal; holidays?: HolidayCalendar; now?: Date } = {}): Promise<MaBreadth> {
  const count = (id: string, period: MaBreadthPeriod) =>
    fetchYahooScreenerCount([{ id, values: [`price${period}MaResult`] }], signal)
  const counts = await Promise.all(
    MA_BREADTH_PERIODS.map((period) =>
      Promise.all([count('priceMaUp', period), count('priceMaDown', period)]),
    ),
  )
  const results = counts.flat()
  const times = results.flatMap((c) => (c.time === null ? [] : [c.time]))
  const { date: today, minutes } = zonedClock(now, 'Asia/Taipei')
  const dateConfirmed =
    holidays !== undefined &&
    isTaiwanTradingDate(today, holidays) &&
    minutes >= MA_DATE_VERIFIED.from &&
    minutes <= MA_DATE_VERIFIED.to &&
    results.every((c) => c.fields.price1D === PREVIOUS_CLOSE_LABEL)
  return {
    date: maBreadthDate(now, holidays),
    dateConfirmed,
    lines: MA_BREADTH_PERIODS.map((period, i) => ({
      period,
      above: counts[i]![0].count,
      below: counts[i]![1].count,
    })),
    time: times.length > 0 ? Math.min(...times) : null,
  }
}

export interface MarketOverview {
  /** Live quotes for the Taiwan indices, near-month TAIEX futures and US indices. */
  quotes: QuoteBatch
  /** Breadth and turnover for the Taiwan indices, open interest for the futures. */
  stats: Part<Partial<Record<InstrumentId, QuoteExtras>>>
  /** Post-close data: the latest day each source has published, which may not be today. */
  institutional: Part<InstitutionalTotals>
  /** The same for TPEx-listed securities. */
  tpexInstitutional: Part<InstitutionalTotals>
  futuresInstitutional: Part<FuturesInstitutional>
  putCall: Part<PutCallRatio>
  highsLows: Part<HighLowCounts>
  maBreadth: Part<MaBreadth>
}

/**
 * The market at a glance, from several sources at once. Each part succeeds or fails on its own, so
 * a slow exchange endpoint never hides the live quotes. `holidays` (Taiwan) dates the
 * moving-average counts; without it, weekdays count as trading days.
 */
export async function fetchMarketOverview({
  signal,
  holidays,
}: { signal?: AbortSignal; holidays?: HolidayCalendar } = {}): Promise<MarketOverview> {
  const [
    quotes,
    stats,
    institutional,
    tpexInstitutional,
    futuresInstitutional,
    putCall,
    highsLows,
    maBreadth,
  ] = await Promise.all([
    fetchQuoteBatch([...OVERVIEW_TW, ...OVERVIEW_GLOBAL], signal),
    settle(() => fetchYahooQuoteExtras(OVERVIEW_TW, signal), 'no statistics'),
    settle(() => fetchLatestInstitutionalTotals('twse', { signal }), 'TWSE published no totals'),
    settle(() => fetchLatestInstitutionalTotals('tpex', { signal }), 'TPEx published no totals'),
    settle(
      async () => (await fetchTaifexInstitutionalFutures(signal))[TX_CONTRACT],
      `TAIFEX listed no ${TX_CONTRACT} positions`,
    ),
    settle(async () => (await fetchTaifexPutCallRatio(signal)).at(-1), 'TAIFEX listed no ratios'),
    settle(() => fetchHighLowCounts(signal), 'no counts'),
    settle(() => fetchMaBreadth({ signal, holidays }), 'no counts'),
  ])
  return {
    quotes,
    stats,
    institutional,
    tpexInstitutional,
    futuresInstitutional,
    putCall,
    highsLows,
    maBreadth,
  }
}
