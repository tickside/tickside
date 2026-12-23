import { holds, type Condition } from './condition'
import type { StockHistory } from './history'

/**
 * What prices did after a condition began to hold, against the market of the same days (ADR
 * 0027): what a named combination has to pass before it may be called a signal.
 */
export interface BacktestResult {
  /** Trading days held. */
  horizon: number
  /** Times it began to hold, and the days those fell on. */
  events: number
  days: number
  /**
   * The mean return over the mean of all the stocks, a ratio, each day counting once: a hundred
   * stocks breaking down in one rout are one observation, not a hundred. Mean against mean: a few
   * stocks soar, so against the median stock any condition at all seems to pay (2026-12-23).
   */
  excess: number
  /** The same in the earlier and the later half of the days. */
  halves: [number, number]
  /** `excess` in standard errors, taking overlapping holding periods as one. */
  t: number
}

interface Stock {
  history: StockHistory
  /** Position of each trading day in `history.prices`. */
  at: ReadonlyMap<string, number>
}

/** Bought at the close of the day after: chips come out in the evening, closes only at the close. */
const ENTRY = 1

function forward({ history, at }: Stock, day: string, horizon: number): number | null {
  const i = at.get(day)
  const close = history.prices?.close
  if (i === undefined || !close) return null
  const [bought, sold] = [close[i + ENTRY], close[i + ENTRY + horizon]]
  return bought && sold ? sold / bought - 1 : null
}

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** Fewer stocks than this are no market to compare with. */
const MARKET_MIN = 20

export function backtest(
  histories: readonly StockHistory[],
  /** The trading days to look for it on, oldest first. */
  days: readonly string[],
  condition: Condition,
  horizons: readonly number[],
): BacktestResult[] {
  const stocks = histories.flatMap((history): Stock[] =>
    history.prices
      ? [{ history, at: new Map(history.prices.date.map((date, i) => [date, i])) }]
      : [],
  )
  const begins: Condition = { all: [condition, { before: 1, of: { not: condition } }] }
  const events = days.map((day) => stocks.filter(({ history }) => holds(begins, history, day)))
  return horizons.map((horizon) => {
    let count = 0
    const daily = days.flatMap((day, i) => {
      const own = events[i]!.flatMap((stock) => forward(stock, day, horizon) ?? [])
      if (own.length === 0) return []
      const market = stocks.flatMap((stock) => forward(stock, day, horizon) ?? [])
      if (market.length < MARKET_MIN) return []
      count += own.length
      return [mean(own) - mean(market)]
    })
    const half = daily.length >> 1
    const excess = daily.length > 0 ? mean(daily) : NaN
    const deviation = Math.sqrt(mean(daily.map((value) => (value - excess) ** 2)))
    return {
      horizon,
      events: count,
      days: daily.length,
      excess,
      halves: [mean(daily.slice(0, half)), mean(daily.slice(half))],
      t: excess / (deviation / Math.sqrt(daily.length / horizon)),
    }
  })
}

/** Buying and selling a stock once: two fees of 0.1425% and the 0.3% tax, a ratio. */
const ROUND_TRIP = 0.00585
/** Some hundred results are looked at together, and two standard errors come up among them by luck. */
const STANDARD_ERRORS = 3
const DAYS_MIN = 60

/**
 * Whether a result earns the name of signal (ADR 0027): more than chance and more than the cost of
 * trading on it, in the earlier and the later half alike. Either way: falling behind counts too.
 */
export const isSignal = ({ days, excess, halves, t }: BacktestResult): boolean =>
  days >= DAYS_MIN &&
  Math.abs(t) >= STANDARD_ERRORS &&
  Math.abs(excess) > ROUND_TRIP &&
  halves.every((half) => half * excess > 0)
