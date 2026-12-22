import { isCommonStockCode, type MarketDay, type PriceAdjustment } from '../domain/market-day'

/** How many stocks closed above or below their `period`-day average. */
export interface BreadthLine {
  period: number
  above: number
  below: number
  /** Exactly on the average. */
  level: number
  /** Listed that day, but with fewer than `period` days of prices: in none of the others. */
  short: number
}

export interface BreadthDay {
  date: string
  /** Against the session before, from its reference price; `null` on the first day given. */
  moves: { up: number; down: number; unchanged: number } | null
  /** In the order of the periods asked for; `null` before that many days were given. */
  lines: (BreadthLine | null)[]
}

/** Prices are money with at most four decimals; adjusting them leaves only float dust. */
const EPSILON = 1e-9
const compare = (a: number, b: number) => {
  const gap = a - b
  return Math.abs(gap) <= EPSILON * Math.max(Math.abs(a), Math.abs(b)) ? 0 : Math.sign(gap)
}

/** The multiplier that puts each date's prices on the last date's scale. */
function factors(dates: readonly string[], events: readonly PriceAdjustment[]): Float64Array {
  const result = new Float64Array(dates.length).fill(1)
  for (const { date, before, reference } of events) {
    // Dates before the event; none when it is older than the window, or after it.
    const until = dates.findIndex((day) => day >= date)
    for (let i = 0; i < until; i++) result[i]! *= reference / before
  }
  return result
}

/**
 * The market's breadth on each of `days` (one venue, oldest first, no trading day missing): how
 * many common stocks closed above their moving averages, and how many rose or fell.
 *
 * - Prices are adjusted ({@link PriceAdjustment}), so an ex-dividend or a capital reduction is not
 *   a move, nor bends an average.
 * - A day a stock did not trade carries its last close, as Yahoo's counts do to within a few
 *   stocks (ADR 0025「口徑」). It then counts in the averages, but as neither up nor down.
 * - A stock counts only on days the exchange lists it: not once delisted, nor while suspended.
 */
export function marketBreadth(
  days: readonly MarketDay[],
  adjustments: readonly PriceAdjustment[],
  periods: readonly number[],
): BreadthDay[] {
  const dates = days.map((day) => day.date)
  const result = dates.map((date, t): BreadthDay => ({
    date,
    moves: t === 0 ? null : { up: 0, down: 0, unchanged: 0 },
    lines: periods.map((period) =>
      t + 1 < period ? null : { period, above: 0, below: 0, level: 0, short: 0 },
    ),
  }))

  const closes = new Map<string, Float64Array>()
  const listed = new Map<string, Uint8Array>()
  days.forEach((day, t) => {
    day.codes.forEach((code, row) => {
      if (!isCommonStockCode(code)) return
      let series = closes.get(code)
      if (!series) {
        series = new Float64Array(days.length).fill(NaN)
        closes.set(code, series)
        listed.set(code, new Uint8Array(days.length))
      }
      series[t] = day.close[row]!
      listed.get(code)![t] = 1
    })
  })
  const events = Map.groupBy(adjustments, (event) => event.code)

  // Running sums of the adjusted, carried closes: sums[t + 1] − sums[t + 1 − n] is n days' total.
  const sums = new Float64Array(days.length + 1)
  for (const [code, series] of closes) {
    const own = events.get(code)
    const factor = own ? factors(dates, own) : null
    const present = listed.get(code)!
    let first = -1
    let last = NaN
    for (let t = 0; t < days.length; t++) {
      const traded = !Number.isNaN(series[t]!)
      const previous = last
      if (traded) {
        last = series[t]! * (factor?.[t] ?? 1)
        if (first < 0) first = t
      }
      sums[t + 1] = sums[t]! + (first < 0 ? 0 : last)
      if (!present[t]) continue

      const day = result[t]!
      if (traded && day.moves && !Number.isNaN(previous)) {
        const move = compare(last, previous)
        day.moves[move > 0 ? 'up' : move < 0 ? 'down' : 'unchanged'] += 1
      }
      for (const line of day.lines) {
        if (!line) continue
        const from = t + 1 - line.period
        if (first < 0 || first > from) {
          line.short += 1
          continue
        }
        const side = compare(last, (sums[t + 1]! - sums[from]!) / line.period)
        line[side > 0 ? 'above' : side < 0 ? 'below' : 'level'] += 1
      }
    }
  }
  return result
}
