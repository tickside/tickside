import { isCommonStockCode, type MarketDay, type PriceAdjustment } from '../../domain/market-day'
import { holds, valueOn, type Condition } from './condition'
import { adjusted, type DailyHistory, type StockHistory } from './history'

/**
 * Which stocks of one exchange meet a condition (ADR 0027): the same conditions the tags and
 * alerts use, over the whole market's closes (ADR 0025).
 */
export interface ScreenResult {
  /** The trading day judged: the last one given. */
  date: string
  codes: string[]
  /** Too little history, or no trade that day: neither in nor out. */
  unknown: string[]
}

/** Every common stock's bars out of `days` (one venue, oldest first), without days not traded. */
export function marketHistories(
  days: readonly MarketDay[],
  adjustments: readonly PriceAdjustment[],
): Map<string, DailyHistory> {
  const histories = new Map<string, DailyHistory>()
  for (const day of days) {
    day.codes.forEach((code, row) => {
      if (!isCommonStockCode(code)) return
      let own = histories.get(code)
      if (!own) {
        own = { date: [], open: [], high: [], low: [], close: [], volume: [], rescales: [] }
        histories.set(code, own)
      }
      if (Number.isNaN(day.close[row])) return
      own.date.push(day.date)
      own.open!.push(day.open[row]!)
      own.high.push(day.high[row]!)
      own.low.push(day.low[row]!)
      own.close.push(day.close[row]!)
      // Lots, as every other history counts them; the exchanges give shares.
      own.volume.push(day.volume[row]! / 1000)
    })
  }
  for (const { code, date, before, reference } of adjustments.toSorted((a, b) =>
    a.date.localeCompare(b.date),
  )) {
    const own = histories.get(code)
    if (own && date > (own.date[0] ?? date)) {
      own.rescales.push({ date, factor: reference / before })
    }
  }
  return histories
}

/** `daily` as conditions read it: on the price scale of its last day. */
export const pricesOf = ({ rescales, ...bars }: DailyHistory): StockHistory => ({
  prices: adjusted(bars, rescales),
})

/** `others`: a stock's other datasets, for conditions that read more than prices. */
export function screen(
  histories: ReadonlyMap<string, DailyHistory>,
  date: string,
  condition: Condition,
  others: (code: string) => Omit<StockHistory, 'prices'> = () => ({}),
): ScreenResult {
  const stocks = new Map<string, StockHistory>()
  for (const [code, daily] of histories) stocks.set(code, { ...others(code), ...pricesOf(daily) })
  const { codes, unknown } = screenAll(stocks, date, [condition])
  return { date, codes, unknown }
}

export interface ScreenAllResult extends ScreenResult {
  /** How many meet each condition by itself: which one leaves so few. */
  alone: number[]
  /** By condition, those that meet all but that one: what dropping it would add. */
  allBut: string[][]
}

/** Which of `stocks` meet every one of `conditions` on `date`; without conditions, none. */
export function screenAll(
  stocks: ReadonlyMap<string, StockHistory>,
  date: string,
  conditions: readonly Condition[],
): ScreenAllResult {
  const result: ScreenAllResult = {
    date,
    codes: [],
    unknown: [],
    alone: conditions.map(() => 0),
    allBut: conditions.map(() => []),
  }
  if (conditions.length === 0) return result
  for (const [code, history] of stocks) {
    const verdicts = conditions.map((condition) => holds(condition, history, date))
    verdicts.forEach((verdict, i) => {
      if (verdict) result.alone[i]! += 1
    })
    const failing = verdicts.indexOf(false)
    if (failing >= 0) {
      const alone = verdicts.every((verdict, i) => verdict === true || i === failing)
      if (alone) result.allBut[failing]!.push(code)
      continue
    }
    if (verdicts.includes(null)) result.unknown.push(code)
    else result.codes.push(code)
  }
  return result
}

/** A stock's day, as traded, for a list of those found. */
export interface TradedRow {
  code: string
  close: number
  /** Against the last close before it, adjusted; `null` on its first day. */
  change: number | null
  /** Shares. */
  volume: number
  /** NT$. */
  turnover: number
}

/** The figures of `codes` on `day`, the most traded first; those without a trade left out. */
export function tradedRows(
  day: MarketDay,
  stocks: ReadonlyMap<string, StockHistory>,
  codes: Iterable<string>,
): TradedRow[] {
  const wanted = new Set(codes)
  return day.codes
    .flatMap((code, row): TradedRow[] => {
      const close = day.close[row]!
      if (!wanted.has(code) || Number.isNaN(close)) return []
      const history = stocks.get(code)
      const change = history ? valueOn({ metric: 'change' }, history, day.date) : null
      return [{ code, close, change, volume: day.volume[row]!, turnover: day.turnover[row]! }]
    })
    .toSorted((a, b) => b.turnover - a.turnover)
}
