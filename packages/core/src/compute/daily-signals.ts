import type { Candle } from '../domain/candle'
import { zonedClock } from '../domain/market'
import type { Quote } from '../domain/quote'
import { bollinger, kd, rsi, sma } from './indicators'

/**
 * Daily-bar and intraday-volume signals for alert conditions (docs/plans/alerts-v2.md, phase B).
 * History is reduced once a day to {@link DailyBars} and {@link IntradayProfile}; each check adds
 * the live quote as today's bar, so conditions move with every quote without refetching.
 */

/** Recent daily bars, oldest first, dated in the market's time zone. */
export interface DailyBars {
  date: string[]
  high: number[]
  low: number[]
  close: number[]
}

/** Enough prior bars for a 52-week high or low (about 250 trading days) and indicator warm-up. */
export const DAILY_BARS_KEPT = 260
/** Prior bars a 52-week figure needs; a few short (holidays, a recent listing) still count. */
const YEAR_BARS = 240

export function dailyBars(candles: readonly Candle[], timeZone: string): DailyBars {
  const kept = candles.slice(-DAILY_BARS_KEPT)
  return {
    date: kept.map((bar) => zonedClock(new Date(bar.time * 1000), timeZone).date),
    high: kept.map((bar) => bar.high),
    low: kept.map((bar) => bar.low),
    close: kept.map((bar) => bar.close),
  }
}

/** Daily series whose last element is today, built from the live quote. */
export interface LiveSeries {
  high: number[]
  low: number[]
  close: number[]
}

/**
 * The bars before `today` (the quote's trading date, `domain/market.ts` `marketDate`) plus today
 * from the quote, so today is counted once (as the quote) whether or not the daily series already
 * holds it. `null` without a trade.
 */
export function withLiveBar(
  bars: DailyBars,
  quote: Pick<Quote, 'price' | 'high' | 'low'>,
  today: string,
): LiveSeries | null {
  const price = quote.price
  if (price === null) return null
  let prior = bars.date.length
  while (prior > 0 && bars.date[prior - 1]! >= today) prior--
  return {
    high: [...bars.high.slice(0, prior), Math.max(quote.high ?? price, price)],
    low: [...bars.low.slice(0, prior), Math.min(quote.low ?? price, price)],
    close: [...bars.close.slice(0, prior), price],
  }
}

/** Price against its `days`-day average including today: 0.02 = 2 % above. */
export function maGap(series: LiveSeries, days: number): number | null {
  if (series.close.length < days) return null
  const ma = sma(series.close, days).at(-1)
  return ma ? series.close.at(-1)! / ma - 1 : null
}

/** Today's high above every high of the `days − 1` bars before it (`days` = 250: 52 weeks). */
export function isNewHigh(series: LiveSeries, days: number): boolean | null {
  const prior = series.high.slice(0, -1)
  if (prior.length < Math.min(days - 1, YEAR_BARS)) return null
  return series.high.at(-1)! > Math.max(...prior.slice(-(days - 1)))
}

export function isNewLow(series: LiveSeries, days: number): boolean | null {
  const prior = series.low.slice(0, -1)
  if (prior.length < Math.min(days - 1, YEAR_BARS)) return null
  return series.low.at(-1)! < Math.min(...prior.slice(-(days - 1)))
}

/** Price above yesterday's high (`up`) or below yesterday's low (`down`). */
export function breaksPreviousRange(series: LiveSeries, side: 'up' | 'down'): boolean | null {
  const n = series.close.length
  if (n < 2) return null
  const price = series.close[n - 1]!
  return side === 'up' ? price > series.high[n - 2]! : price < series.low[n - 2]!
}

/** Consecutive days, today included, closing above (`up`) or below (`down`) the day before. */
export function streak(series: LiveSeries, side: 'up' | 'down'): number | null {
  const { close } = series
  if (close.length < 2) return null
  let days = 0
  for (let i = close.length - 1; i > 0; i--) {
    const moved = side === 'up' ? close[i]! > close[i - 1]! : close[i]! < close[i - 1]!
    if (!moved) break
    days++
  }
  return days
}

/** Bars before KD, which starts from 50, has settled enough to call a cross. */
const KD_WARM_UP = 30

/** KD(9) crossing today: K from at or below D yesterday to above it (`golden`), or the reverse. */
export function kdCross(series: LiveSeries, side: 'golden' | 'dead'): boolean | null {
  if (series.close.length < KD_WARM_UP) return null
  const { k, d } = kd(series.high, series.low, series.close, 9)
  const [k0, k1, d0, d1] = [k.at(-2), k.at(-1), d.at(-2), d.at(-1)]
  if (k0 == null || k1 == null || d0 == null || d1 == null) return null
  return side === 'golden' ? k0 <= d0 && k1 > d1 : k0 >= d0 && k1 < d1
}

/** RSI (Wilder) with today's price, 0–100. */
export function rsiNow(series: LiveSeries, period: number): number | null {
  return rsi(series.close, period).at(-1) ?? null
}

/** Price at or beyond the 20-day, 2-σ Bollinger band. */
export function touchesBand(series: LiveSeries, side: 'upper' | 'lower'): boolean | null {
  const bands = bollinger(series.close, 20, 2)
  const band = (side === 'upper' ? bands.upper : bands.lower).at(-1)
  if (band == null) return null
  const price = series.close.at(-1)!
  return side === 'upper' ? price >= band : price <= band
}

/**
 * The average cumulative volume at each 5-minute mark of the session, over up to
 * {@link PROFILE_DAYS} trading days before `today`. `marks` are minutes since midnight in the
 * market's time zone, every 5 minutes from the open to the close (Yahoo labels intraday bars by
 * their close).
 */
export interface IntradayProfile {
  marks: number[]
  cumulative: number[]
  days: number
}

export const PROFILE_DAYS = 5
/** A day further back than this does not describe today's trading. */
const PROFILE_MAX_AGE_DAYS = 14
const MARK_MINUTES = 5

/**
 * Yahoo leaves out 5-minute bars without trades, so a thinly traded stock has fewer bars a day
 * and its window reaches further back (review 2026-12-08: 1220.TW had 9–34 bars a day). Days are
 * therefore the last {@link PROFILE_DAYS} dates with trades before `today`, within
 * {@link PROFILE_MAX_AGE_DAYS}; the oldest date in the response is left out, as it may start
 * part-way through. A mark with no bar adds nothing, as no trade did.
 */
export function intradayProfile(
  fiveMinute: readonly Candle[],
  timeZone: string,
  today: string,
  session: { open: number; close: number },
): IntradayProfile | null {
  const byDay = new Map<string, { minute: number; volume: number }[]>()
  for (const bar of fiveMinute) {
    const clock = zonedClock(new Date(bar.time * 1000), timeZone)
    if (clock.date >= today) continue
    byDay.set(clock.date, [
      ...(byDay.get(clock.date) ?? []),
      { minute: clock.minutes, volume: bar.volume },
    ])
  }
  const oldestAllowed = shiftDate(today, -PROFILE_MAX_AGE_DAYS)
  const dates = [...byDay.keys()].toSorted()
  const days = dates
    .slice(1)
    .filter((date) => date >= oldestAllowed)
    .slice(-PROFILE_DAYS)
    .map((date) => byDay.get(date)!)
  if (days.length === 0) return null
  const marks: number[] = []
  for (let m = session.open + MARK_MINUTES; m <= session.close; m += MARK_MINUTES) marks.push(m)
  const cumulative = marks.map((mark) => {
    let total = 0
    for (const bars of days) {
      for (const bar of bars) if (bar.minute <= mark) total += bar.volume
    }
    return total / days.length
  })
  return { marks, cumulative, days: days.length }
}

/**
 * Today's volume so far against the average volume by the same time of day: 2 = twice as busy.
 * Between marks the average is interpolated, except into the last one, which holds the closing
 * auction (Taiwan: no trades 13:25–13:30, then the auction): there the mark before stands.
 * `null` in the first mark of the session (the ratio swings wildly there).
 */
export function volumeRatio(
  profile: IntradayProfile,
  volume: number,
  at: number,
  timeZone: string,
): number | null {
  const minute = zonedClock(new Date(at), timeZone).minutes
  const { marks, cumulative } = profile
  if (marks.length === 0 || minute < marks[0]!) return null
  let expected = cumulative.at(-1)!
  for (let i = 0; i < marks.length - 1; i++) {
    if (minute < marks[i + 1]!) {
      const last = i + 1 === marks.length - 1
      const share = last ? 0 : (minute - marks[i]!) / (marks[i + 1]! - marks[i]!)
      expected = cumulative[i]! + (cumulative[i + 1]! - cumulative[i]!) * share
      break
    }
  }
  return expected > 0 ? volume / expected : null
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
