import { isCommonStockCode, type MarketDay, type PriceAdjustment } from '../../domain/market-day'
import { holds, type Condition } from './condition'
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
        own = { date: [], high: [], low: [], close: [], volume: [], rescales: [] }
        histories.set(code, own)
      }
      if (Number.isNaN(day.close[row])) return
      own.date.push(day.date)
      own.high.push(day.high[row]!)
      own.low.push(day.low[row]!)
      own.close.push(day.close[row]!)
      own.volume.push(day.volume[row]!)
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

/** `others`: a stock's other datasets, for conditions that read more than prices. */
export function screen(
  histories: ReadonlyMap<string, DailyHistory>,
  date: string,
  condition: Condition,
  others: (code: string) => Omit<StockHistory, 'prices'> = () => ({}),
): ScreenResult {
  const result: ScreenResult = { date, codes: [], unknown: [] }
  for (const [code, daily] of histories) {
    const { rescales, ...bars } = daily
    const history = { ...others(code), prices: adjusted(bars, rescales) }
    const verdict = holds(condition, history, date)
    if (verdict === null) result.unknown.push(code)
    else if (verdict) result.codes.push(code)
  }
  return result
}
