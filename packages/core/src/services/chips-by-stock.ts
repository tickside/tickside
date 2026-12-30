import { createRateLimiter, sharedLimiterStore } from '../data/http/rate-limiter'
import {
  BROKER_HISTORY_MAX_DAYS,
  fetchYahooBrokerTrades,
} from '../data/sources/yahoo/broker-trades'
import { fetchYahooHolderStats } from '../data/sources/yahoo/holder-stats'
import { shiftDate } from '../domain/dates'
import type { InstrumentId } from '../domain/instrument'
import { taipeiDate, type HolidayCalendar } from '../domain/market'
import { isOutBy, latestDue } from '../domain/publication'
import { isBehind, type StockDataset, type StockRows } from '../domain/stock-rows'

/**
 * What the sources only give a stock at a time, for many stocks (ADR 0027「選股」): 主力 of the
 * last 30 days and the large holders of the last year, one request each.
 */

/**
 * Two thirds of what Yahoo is asked at most (`yahooLimiter`, which these requests count in too), so
 * that quotes and what the user opens meanwhile find room: a hundred stocks in some 40 seconds.
 */
const PER_WINDOW = 12
const WINDOW_MS = 5000
export const SECONDS_PER_STOCK = WINDOW_MS / 1000 / PER_WINDOW
/** As many are worth having under way. */
export const STOCKS_AT_ONCE = 4
const limiter = createRateLimiter({
  limit: PER_WINDOW,
  windowMs: WINDOW_MS,
  concurrency: STOCKS_AT_ONCE,
  store: sharedLimiterStore('tickside:limiter:yahoo-by-stock'),
})

/** The longest any condition reaches back is a year. */
const HOLDER_DAYS = 385

const FETCH: Readonly<
  Record<
    StockDataset,
    (id: InstrumentId, now: Date, signal?: AbortSignal) => Promise<Omit<StockRows, 'asked'>>
  >
> = {
  // As many days as the stock's own page asks for: Yahoo keeps an answer for each number of days,
  // and they are not renewed together (data-sources §11).
  brokers: async (id, _now, signal) => {
    const days = await fetchYahooBrokerTrades(id, BROKER_HISTORY_MAX_DAYS, signal)
    return { date: days.map(({ date }) => date), value: days.map(({ net }) => net) }
  },
  holders: async (id, now, signal) => {
    const to = taipeiDate(now)
    const weeks = await fetchYahooHolderStats(id, { from: shiftDate(to, -HOLDER_DAYS), to }, signal)
    // Yahoo skips a week now and then.
    const known = weeks.toReversed().filter(({ majorRatio }) => majorRatio !== null)
    return {
      date: known.map(({ date }) => date),
      value: known.map(({ majorRatio }) => majorRatio!),
    }
  },
}

export async function fetchStockRows(
  dataset: StockDataset,
  id: InstrumentId,
  { now = new Date(), signal }: { now?: Date; signal?: AbortSignal } = {},
): Promise<StockRows> {
  const rows = await limiter.schedule(() => FETCH[dataset](id, now, signal), signal)
  return { ...rows, asked: now.getTime() }
}

/**
 * The day 主力 is judged on: the latest it is reliably out for. Stocks have it more than an hour
 * apart (data-sources §12), and one day has to do for all.
 */
export const brokersDay = (now: Date, holidays?: HolidayCalendar) =>
  latestDue('brokers', now, holidays)

/** A stock that is late, or did not trade: how long before it is asked for again. */
const LATE_MS = 30 * 60_000
/** A week comes out at a time never measured, dated no sooner than six days after the last. */
const WEEK_DAYS = 6
const WEEK_CHECK_MS = 12 * 60 * 60_000
/** Asked for this much after `now`, which may be a moment old, is no sign of a wrong clock. */
const CLOCK_SLACK_MS = 60_000

/**
 * Whether to ask again at `now`, by what there is of a stock: not once it has `day`, which is the
 * one judged and may be before the latest there is, or the latest week there can be. Later corrections are not looked for. Told of thousands
 * at a time, so what is the same for all is worked out once.
 */
export function rowsDue(
  dataset: StockDataset,
  now: Date,
  day: string,
): (rows: StockRows | undefined) => boolean {
  const time = now.getTime()
  const latestPast = shiftDate(taipeiDate(now), -WEEK_DAYS)
  return (rows) => {
    // From when the computer's clock was ahead, there is no telling.
    if (!rows || rows.asked > time + CLOCK_SLACK_MS) return true
    const waited = time - rows.asked
    if (dataset === 'holders') {
      return waited >= WEEK_CHECK_MS && (rows.date.at(-1) ?? '') <= latestPast
    }
    return (
      isBehind(dataset, rows, day) && (waited >= LATE_MS || !isOutBy('brokers', day, rows.asked))
    )
  }
}
