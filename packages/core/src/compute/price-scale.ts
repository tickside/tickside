import { periodKey, type Candle, type CandlePeriod, type DailyHistory } from '../domain/candle'
import type { DividendPayout } from '../domain/fundamentals'
import { zonedClock } from '../domain/market'
import type { AdjustmentRecord, PriceAdjustment } from '../domain/market-day'

/**
 * Candles on the price scale of the last one (還原權息), for a chart that reaches further back than
 * the exchanges' own reports are kept (docs/decisions/0033).
 */
export type Rescales = DailyHistory['rescales']

const longOf = (period: CandlePeriod) => (period === 'w' || period === 'm' ? period : null)
/** What a stock dividend is counted in: NT$ of a share's par value, 10 whatever it is now. */
const PAR = 10

export interface ScaleSources {
  /** The exchange's reports of every kind, for the dates they cover; `null` while not known. */
  record: Pick<AdjustmentRecord, 'from' | 'to' | 'events'> | null
  /** Capital reductions, par value changes and splits, for the years before those. */
  changes: readonly PriceAdjustment[]
  /** Every dividend, for the years before those and for today, whose reports come after the close. */
  payouts: readonly DividendPayout[]
}

/**
 * The changes of one security's price scale through its last candle, oldest first: as the
 * exchange reported them where it did, else worked out from the dividends. New shares sold to the
 * holders are only in the reports. `bars` are its candles as traded: a dividend is a share of the
 * close before it, which is not known of the older ones.
 */
export function rescalesOf(
  code: string,
  { record, changes, payouts }: ScaleSources,
  bars: readonly Candle[],
  { period, timeZone }: { period: CandlePeriod; timeZone: string },
): Rescales {
  const own = (events: readonly PriceAdjustment[]) => events.filter((event) => event.code === code)
  const recorded = own(record?.events ?? [])
  // The last day's may have come out after it was asked for.
  const covered = (date: string) => record !== null && date >= record.from && date < record.to
  const factors = new Map<string, number>()
  // A day can have two, a reduction and a dividend; those reported twice are the same.
  const reported = new Set(recorded.map(({ date }) => date))
  const earlier = own(changes).filter(({ date }) => !covered(date) && !reported.has(date))
  for (const { date, before, reference } of [...earlier, ...recorded]) {
    if (before > 0 && reference > 0) {
      factors.set(date, (factors.get(date) ?? 1) * (reference / before))
    }
  }

  const paid = new Map<string, { cash: number; stock: number; before: number | null }>()
  const pay = (date: string, before: number | null) => {
    const day = paid.get(date) ?? { cash: 0, stock: 0, before: null }
    day.before ??= before
    paid.set(date, day)
    return day
  }
  for (const { cash, stock, previousClose } of payouts) {
    if (cash) pay(cash.exDate, previousClose).cash += cash.amount
    if (stock) {
      pay(stock.exDate, stock.exDate === cash?.exDate ? previousClose : null).stock += stock.amount
    }
  }
  const dates = bars.map((bar) => zonedClock(new Date(bar.time * 1000), timeZone).date)
  const long = longOf(period)
  const keyOf = (date: string) => (long ? periodKey(date, long) : date)
  const keys = dates.map(keyOf)
  // Taiwan's weeks and months are dated by their last trading day: one of today has today in it.
  const last = dates.at(-1) ?? ''
  for (const [date, { cash, stock, before }] of paid) {
    if (covered(date) || factors.has(date)) continue
    const close = before ?? bars[keys.findLastIndex((key) => key < keyOf(date))]?.close
    const factor = close ? (close - cash) / (1 + stock / PAR) / close : 0
    if (factor > 0) factors.set(date, factor)
  }
  return [...factors]
    .filter(([date]) => date <= last)
    .map(([date, factor]) => ({ date, factor }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

/** No weekday of its week or month comes before it: the whole bar is on the new scale. */
function opensPeriod(date: string, period: 'w' | 'm'): boolean {
  const key = periodKey(date, period)
  const day = new Date(`${date}T00:00:00Z`)
  for (;;) {
    day.setUTCDate(day.getUTCDate() - 1)
    if (periodKey(day.toISOString().slice(0, 10), period) !== key) return true
    if (day.getUTCDay() % 6 !== 0) return false
  }
}

/** A change this large is no dividend: trading was halted for days before it. */
const HALTED = 0.15
/**
 * Whether a bar opened on the new scale already, told by its open against the close before it: a
 * reduction in the middle of a week is often its first day of trading.
 */
function opensAfter(open: number, before: number | undefined, factor: number): boolean {
  if (before === undefined || Math.abs(factor - 1) <= HALTED) return false
  const move = Math.log(open / before)
  return Math.abs(move - Math.log(factor)) < Math.abs(move)
}

export interface RescaledCandles {
  candles: Candle[]
  /** What each candle's close was multiplied by. */
  factors: number[]
}

/**
 * Candles on the scale after the last of `rescales`; volumes stay as traded.
 *
 * A week or month that a change falls within has prices of both scales, and which side of it the
 * high and the low were on is not known. Going down in price, the high is taken to be from before
 * and the low from after, and the other way round going up: against bars made of adjusted days, half
 * a percent off on average, 2% in the months of a reduction (docs/decisions/0033).
 */
export function rescaleCandles(
  candles: readonly Candle[],
  period: CandlePeriod,
  timeZone: string,
  rescales: Rescales,
): RescaledCandles {
  const factors = candles.map(() => 1)
  if (rescales.length === 0) return { candles: [...candles], factors }
  const long = longOf(period)
  const keyOf = (date: string) => (long ? periodKey(date, long) : date)
  const events = rescales.map(({ date, factor }) => ({
    factor,
    key: keyOf(date),
    within: long !== null && !opensPeriod(date, long),
  }))
  const result: Candle[] = [...candles]
  let next = events.length - 1
  let after = 1
  for (let i = candles.length - 1; i >= 0; i--) {
    const bar = candles[i]!
    const key = keyOf(zonedClock(new Date(bar.time * 1000), timeZone).date)
    for (; next >= 0 && events[next]!.key > key; next--) after *= events[next]!.factor
    factors[i] = after
    let inside = 1
    for (; next >= 0 && events[next]!.key === key; next--) {
      // Between two bars it is for those before this one.
      if (
        !events[next]!.within ||
        opensAfter(bar.open, candles[i - 1]?.close, events[next]!.factor)
      ) {
        break
      }
      inside *= events[next]!.factor
    }
    const open = bar.open * after * inside
    const close = bar.close * after
    result[i] = {
      ...bar,
      open,
      close,
      high: Math.max(bar.high * after * (inside < 1 ? inside : 1), open, close),
      low: Math.min(bar.low * after * (inside > 1 ? inside : 1), open, close),
    }
    after *= inside
    for (; next >= 0 && events[next]!.key === key; next--) after *= events[next]!.factor
  }
  return { candles: result, factors }
}
