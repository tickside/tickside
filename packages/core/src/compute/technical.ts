import type { Candle } from '../domain/candle'
import { zonedClock } from '../domain/market'
import type { Quote } from '../domain/quote'

import { rescaleCandles, type Rescales } from './price-scale'
import { isRescaled } from './stock-features/history'

/**
 * Daily-bar context for list columns (distance to the 20-day average, 5-day return, 52-week
 * position), reduced to what those columns need so it is small enough to cache for every
 * instrument in a list. The live price is combined at render time with {@link technicalSnapshot},
 * so the columns move with each quote without refetching history.
 */
export interface DailyReference {
  /** Last 21 bars, oldest first, dated in the market's time zone (`YYYY-MM-DD`). */
  recent: { date: string; close: number }[]
  /** Last bar's range; it may be today's bar, which the live quote supersedes. */
  last: { date: string; high: number; low: number } | null
  /** High and low of up to 250 bars before the last one. */
  high: number | null
  low: number | null
  /** Bars available before the last one (a 52-week figure needs about 250). */
  history: number
  /**
   * The last change of the price scale these are adjusted for, `null` without one; left out where
   * they are as traded.
   */
  rescaled?: string | null
}

const RECENT = 21
const YEAR = 250

/** `rescales`: put the bars on the scale after the last of them (還原權息). */
export function dailyReference(
  traded: readonly Candle[],
  timeZone: string,
  rescales?: Rescales,
): DailyReference {
  const bars = rescales ? rescaleCandles(traded, 'd', timeZone, rescales).candles : traded
  const date = (bar: Candle) => zonedClock(new Date(bar.time * 1000), timeZone).date
  const lastBar = bars.at(-1)
  const window = bars.slice(-YEAR - 1, -1)
  return {
    recent: bars.slice(-RECENT).map((bar) => ({ date: date(bar), close: bar.close })),
    last: lastBar ? { date: date(lastBar), high: lastBar.high, low: lastBar.low } : null,
    high: window.length > 0 ? Math.max(...window.map((bar) => bar.high)) : null,
    low: window.length > 0 ? Math.min(...window.map((bar) => bar.low)) : null,
    history: window.length,
    ...(rescales && { rescaled: rescales.at(-1)?.date ?? null }),
  }
}

export interface TechnicalSnapshot {
  /** Price relative to the 20-day average including today: 0.03 = 3% above. */
  ma20Gap: number | null
  /** Change against the close five trading days ago. */
  return5d: number | null
  /** Where the price sits in its 52-week range: 0 = at the low, 1 = at the high. */
  range52w: number | null
}

const EMPTY: TechnicalSnapshot = { ma20Gap: null, return5d: null, range52w: null }

/**
 * An adjusted reference on the scale of today's quote. On an ex-dividend day the exchange's report
 * comes after the close, but its reference price is midway between the day's limits, within half
 * a tick; `null` for a security without limits.
 */
function onScaleOf(reference: DailyReference, quote: Quote, today: string): DailyReference | null {
  const { rescaled, last } = reference
  if (rescaled === undefined || rescaled === today || !isRescaled(quote)) return reference
  if (quote.limitUp === null || quote.limitDown === null) return null
  const factor = (quote.limitUp + quote.limitDown) / 2 / quote.prevClose
  const scaled = (value: number | null) => value && value * factor
  // Today's own bar, if it is there, is on today's scale; it is not used.
  return {
    ...reference,
    recent: reference.recent.map((bar) => ({ ...bar, close: bar.close * factor })),
    last:
      last && last.date < today
        ? { ...last, high: last.high * factor, low: last.low * factor }
        : last,
    high: scaled(reference.high),
    low: scaled(reference.low),
  }
}

/**
 * Combines history with the live quote. Bars dated on or after the quote's trading day are
 * dropped, so today (or, at the weekend, Friday) is counted once — as the quote — whether or not
 * the daily series already contains it.
 */
export function technicalSnapshot(
  before: DailyReference,
  quote: Quote,
  timeZone: string,
): TechnicalSnapshot {
  const price = quote.price
  if (price === null || quote.time <= 0) return EMPTY
  const today = zonedClock(new Date(quote.time), timeZone).date
  const reference = onScaleOf(before, quote, today)
  if (!reference) return EMPTY
  const prior = reference.recent.filter((bar) => bar.date < today).map((bar) => bar.close)

  const last19 = prior.slice(-19)
  const ma20 = last19.length === 19 ? (last19.reduce((a, b) => a + b, 0) + price) / 20 : null
  const fiveAgo = prior.length >= 5 ? prior.at(-5)! : null

  const range = week52Range(reference, quote, timeZone)
  const range52w =
    range && range.high > range.low ? (price - range.low) / (range.high - range.low) : null

  return {
    ma20Gap: ma20 ? price / ma20 - 1 : null,
    return5d: fiveAgo ? price / fiveAgo - 1 : null,
    range52w,
  }
}

/**
 * 52-week high and low including today's live range: the reference's year before its last bar,
 * plus that bar if it is from an earlier day than the quote, plus today's quote. `null` with
 * less than about a year of history (a recent listing). {@link technicalSnapshot}'s 52-week
 * position uses the same bounds.
 */
export function week52Range(
  reference: DailyReference,
  quote: Quote,
  timeZone: string,
): { high: number; low: number } | null {
  if (reference.high === null || reference.low === null || quote.time <= 0) return null
  const today = zonedClock(new Date(quote.time), timeZone).date
  const lastIsPrior = reference.last !== null && reference.last.date < today
  if (reference.history + (lastIsPrior ? 1 : 0) < YEAR - 10) return null
  const highs = [reference.high]
  const lows = [reference.low]
  if (lastIsPrior) {
    highs.push(reference.last!.high)
    lows.push(reference.last!.low)
  }
  for (const value of [quote.price, quote.high]) if (value !== null) highs.push(value)
  for (const value of [quote.price, quote.low]) if (value !== null) lows.push(value)
  return { high: Math.max(...highs), low: Math.min(...lows) }
}
