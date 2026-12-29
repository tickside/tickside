import { periodKey, type Candle } from '../../domain/candle'
import { taipeiDate } from '../../domain/market'
import type { PriceAdjustment } from '../../domain/market-day'
import { adjusted, type Series } from '../stock-features/history'

/** One security's bars, oldest first, on the price scale of the last: what patterns are found in. */
export interface Bars {
  date: readonly string[]
  open: Float64Array
  high: Float64Array
  low: Float64Array
  close: Float64Array
  /** `NaN` where shares are not comparable (a split since). */
  volume: Float64Array
}

const column = (values: ArrayLike<number | null>) =>
  Float64Array.from(values, (value) => value ?? Number.NaN)

/** `null` without opening prices, which candlesticks are drawn from. */
export function barsOf(prices: Series<'prices'>): Bars | null {
  const { date, open, high, low, close, volume } = prices
  if (!open || date.length === 0) return null
  return {
    date,
    open: column(open),
    high: column(high),
    low: column(low),
    close: column(close),
    volume: column(volume),
  }
}

const TAIPEI_MS = 8 * 60 * 60_000

/**
 * Reads hourly bars of Taiwan's stocks, on the price scale of the last, dated `YYYY-MM-DD HH:mm`:
 * ordered as text, also against a plain date. One reader for many stocks: they share their times,
 * and formatting each anew takes seconds.
 */
export function hourlyReader() {
  const stamps = new Map<number, string>()
  const stamp = ({ time }: Candle) => {
    let own = stamps.get(time)
    if (own === undefined) {
      const at = time * 1000
      own = `${taipeiDate(new Date(at))} ${new Date(at + TAIPEI_MS).toISOString().slice(11, 16)}`
      stamps.set(time, own)
    }
    return own
  }
  return (candles: readonly Candle[], adjustments: readonly PriceAdjustment[]): Bars | null => {
    const rescales = adjustments
      .toSorted((a, b) => a.date.localeCompare(b.date))
      .map(({ date, before, reference }) => ({ date, factor: reference / before }))
    const bars = {
      date: candles.map(stamp),
      open: candles.map((bar) => bar.open),
      high: candles.map((bar) => bar.high),
      low: candles.map((bar) => bar.low),
      close: candles.map((bar) => bar.close),
      volume: candles.map((bar) => bar.volume),
    }
    return barsOf(adjusted(bars, rescales))
  }
}

/** The market's stocks share their days: some hundreds, against a date to work out for each bar. */
const weeks = new Map<string, string>()
function weekOf(day: string): string {
  let week = weeks.get(day)
  if (week === undefined) {
    week = periodKey(day, 'w')
    weeks.set(day, week)
  }
  return week
}

/** The weeks (Monday to Friday) of daily bars, each dated by its last day; the last may go on. */
export function weekly({ date, open, high, low, close, volume }: Bars): Bars {
  const starts: number[] = []
  let week = ''
  date.forEach((day, i) => {
    const key = weekOf(day)
    if (key !== week) starts.push(i)
    week = key
  })
  const ends = starts.map((_, k) => (starts[k + 1] ?? date.length) - 1)
  const over = (values: Float64Array, fold: (a: number, b: number) => number) =>
    Float64Array.from(starts, (start, k) =>
      // Not `reduce(fold)`: it hands on the index and the array too, and Math.max takes them all.
      values.subarray(start, ends[k]! + 1).reduce((a, b) => fold(a, b)),
    )
  return {
    date: ends.map((end) => date[end]!),
    open: Float64Array.from(starts, (start) => open[start]!),
    high: over(high, Math.max),
    low: over(low, Math.min),
    close: Float64Array.from(ends, (end) => close[end]!),
    volume: over(volume, (a, b) => a + b),
  }
}
