import type { Candle } from '../domain/candle'
import { zonedClock } from '../domain/market'
import type { Quote } from '../domain/quote'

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
}

const RECENT = 21
const YEAR = 250

export function dailyReference(bars: readonly Candle[], timeZone: string): DailyReference {
  const date = (bar: Candle) => zonedClock(new Date(bar.time * 1000), timeZone).date
  const lastBar = bars.at(-1)
  const window = bars.slice(-YEAR - 1, -1)
  return {
    recent: bars.slice(-RECENT).map((bar) => ({ date: date(bar), close: bar.close })),
    last: lastBar ? { date: date(lastBar), high: lastBar.high, low: lastBar.low } : null,
    high: window.length > 0 ? Math.max(...window.map((bar) => bar.high)) : null,
    low: window.length > 0 ? Math.min(...window.map((bar) => bar.low)) : null,
    history: window.length,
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
 * Combines history with the live quote. Bars dated on or after the quote's trading day are
 * dropped, so today (or, at the weekend, Friday) is counted once — as the quote — whether or not
 * the daily series already contains it.
 */
export function technicalSnapshot(
  reference: DailyReference,
  quote: Quote,
  timeZone: string,
): TechnicalSnapshot {
  const price = quote.price
  if (price === null || quote.time <= 0) return EMPTY
  const today = zonedClock(new Date(quote.time), timeZone).date
  const prior = reference.recent.filter((bar) => bar.date < today).map((bar) => bar.close)

  const last19 = prior.slice(-19)
  const ma20 = last19.length === 19 ? (last19.reduce((a, b) => a + b, 0) + price) / 20 : null
  const fiveAgo = prior.length >= 5 ? prior.at(-5)! : null

  let range52w: number | null = null
  const lastIsPrior = reference.last !== null && reference.last.date < today
  const history = reference.history + (lastIsPrior ? 1 : 0)
  if (history >= YEAR - 10 && reference.high !== null && reference.low !== null) {
    const highs = [reference.high, price, quote.high ?? price]
    const lows = [reference.low, price, quote.low ?? price]
    if (lastIsPrior) {
      highs.push(reference.last!.high)
      lows.push(reference.last!.low)
    }
    const high = Math.max(...highs)
    const low = Math.min(...lows)
    range52w = high > low ? (price - low) / (high - low) : null
  }

  return {
    ma20Gap: ma20 ? price / ma20 - 1 : null,
    return5d: fiveAgo ? price / fiveAgo - 1 : null,
    range52w,
  }
}
