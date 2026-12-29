import { bollinger, kd, rsi } from '../indicators'
import { CANDLE_BY_ID, candleAt } from '../patterns/candlesticks'
import type { Column, DatasetId, Series, StockHistory } from './history'

/**
 * Numbers read off a security's history on any one day (ADR 0027). Conditions compare them; a new
 * one is one more entry here, usable at once wherever conditions are. Ids and parameter names are
 * stored in what users save: never rename one.
 */
export type Params = Readonly<Record<string, number | string>>
export type Unit = 'price' | 'lots' | 'days' | 'weeks' | 'times' | 'ratio' | 'money' | 'index'

export interface Metric {
  id: string
  unit: Unit
  data: DatasetId
  /** On the series' `i`-th day; `null` when there is too little to tell. */
  at: (history: StockHistory, i: number, params: Params) => number | null
  /**
   * How many of the series' days it reads, the `i`-th included, before more of them make no
   * difference. A recent listing may be told from fewer.
   */
  reach: (params: Params) => number
}

const define = <D extends DatasetId>(
  id: string,
  data: D,
  unit: Unit,
  at: (series: Series<D>, i: number, params: Params) => number | null,
  reach: (params: Params) => number = () => 1,
): Metric => ({
  id,
  data,
  unit,
  reach,
  at: (history, i, params) => {
    const series = history[data] as Series<D> | null | undefined
    return series ? at(series, i, params) : null
  },
})

const number = (params: Params, key: string, fallback: number) => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}
const read = (column: Column, i: number): number | null => {
  const value = i < 0 ? null : column[i]
  return value === null || value === undefined || Number.isNaN(value) ? null : value
}
/** Of `n` values up to and including the `i`-th; `null` when one of them is missing. */
function fold(column: Column, i: number, n: number, add: (total: number, value: number) => number) {
  let total: number | null = null
  for (let k = i - n + 1; k <= i; k++) {
    const value = read(column, k)
    if (value === null) return null
    total = total === null ? value : add(total, value)
  }
  return total
}
const sum = (column: Column, i: number, n: number) => fold(column, i, n, (a, b) => a + b)
const size = (value: number) => Math.abs(value)
/** A share of nothing: anything is infinitely more, nothing is nothing. */
const over = (value: number, base: number) =>
  base === 0 ? (value === 0 ? 0 : Infinity) : value / base

const YEAR = 250
/** Bars that still count as a year (holidays, a recent listing). */
const YEAR_MIN = 240

/** A year makes do with a few bars fewer. */
const barsOfSpan = (days: number) => (days === YEAR ? YEAR_MIN : days)

/** The best of the `days − 1` bars before the `i`-th. */
function best(column: Column, i: number, days: number, of: (a: number, b: number) => number) {
  const wanted = days - 1
  const n = days === YEAR ? Math.min(wanted, i) : wanted
  return days === YEAR && n < YEAR_MIN - 1 ? null : fold(column, i - 1, n, of)
}

function dailyMove(close: Column, i: number): number | null {
  const [now, before] = [read(close, i), read(close, i - 1)]
  return now === null || !before ? null : now / before - 1
}

/** Days in a row up to the `i`-th with the same sign as it; negative for a run of negatives. */
function run(at: (i: number) => number | null, i: number): number | null {
  const last = at(i)
  if (last === null) return null
  const sign = Math.sign(last)
  if (sign === 0) return 0
  let days = 1
  for (; ; days++) {
    const value = at(i - days)
    if (value === null || Math.sign(value) !== sign) return sign * days
  }
}

/** Bars that settle an indicator which starts from a guess; the ones before no longer matter. */
const SETTLED = 250
/** The last bars up to the `i`-th as plain numbers; `null` when one is missing. */
function tail(column: Column, i: number, n = SETTLED): number[] | null {
  const values: number[] = []
  for (let k = Math.max(0, i - n + 1); k <= i; k++) {
    const value = read(column, k)
    if (value === null) return null
    values.push(value)
  }
  return values
}
/** Bars before KD, which starts from 50, has settled enough to go by: 29 for the usual nine. */
const barsOfKd = (params: Params) => number(params, 'period', 9) + 20
function kdOf(s: Series<'prices'>, i: number, params: Params): { k: number; d: number } | null {
  const period = number(params, 'period', 9)
  // Each bar takes away a third of what it started from: after sixty nothing is left of it.
  const n = period + 60
  const [high, low, close] = [tail(s.high, i, n), tail(s.low, i, n), tail(s.close, i, n)]
  if (!high || !low || !close || close.length < barsOfKd(params)) return null
  const lines = kd(high, low, close, period)
  const [k, d] = [lines.k.at(-1), lines.d.at(-1)]
  return k == null || d == null ? null : { k, d }
}
function bandOf(s: Series<'prices'>, i: number, params: Params, side: 'upper' | 'lower') {
  const period = number(params, 'period', 20)
  const closes = tail(s.close, i, period)
  return closes && (bollinger(closes, period, number(params, 'width', 2))[side].at(-1) ?? null)
}

const flowOf = (series: Series<'institutional'>, params: Params) =>
  params.group === 'trust' ? series.trust : series.foreign

const FLOW_DAYS = 60
/** The median size of the days it traded, of the 59 before; 0 when it hardly ever did. */
function usualFlow(flow: Column, i: number): number {
  const sizes: number[] = []
  for (let k = Math.max(0, i - FLOW_DAYS + 1); k < i; k++) {
    const value = read(flow, k)
    if (value) sizes.push(size(value))
  }
  sizes.sort((a, b) => a - b)
  return sizes[sizes.length >> 1] ?? 0
}

function balanceChange(balance: Column, i: number, days: number): number | null {
  const [now, before] = [read(balance, i), read(balance, i - days)]
  return now === null || before === null ? null : now - before
}

const ALL: readonly Metric[] = [
  define('close', 'prices', 'price', (s, i) => read(s.close, i)),
  define('high', 'prices', 'price', (s, i) => read(s.high, i)),
  define('low', 'prices', 'price', (s, i) => read(s.low, i)),
  /** The average close of `days` days, this one included. */
  define(
    'ma',
    'prices',
    'price',
    (s, i, p) => {
      const days = number(p, 'days', 20)
      const total = sum(s.close, i, days)
      return total === null ? null : total / days
    },
    (p) => number(p, 'days', 20),
  ),
  /** The high to pass for a new high of `days` days. */
  define(
    'prior-high',
    'prices',
    'price',
    (s, i, p) => best(s.high, i, number(p, 'days', 60), Math.max),
    (p) => barsOfSpan(number(p, 'days', 60)),
  ),
  define(
    'prior-low',
    'prices',
    'price',
    (s, i, p) => best(s.low, i, number(p, 'days', 60), Math.min),
    (p) => barsOfSpan(number(p, 'days', 60)),
  ),
  define(
    'change',
    'prices',
    'ratio',
    (s, i) => dailyMove(s.close, i),
    () => 2,
  ),
  /** The day's move, signed, in standard deviations of the `days` daily moves before it. */
  define(
    'change-times',
    'prices',
    'times',
    (s, i, p) => {
      const days = number(p, 'days', 60)
      const now = dailyMove(s.close, i)
      const moves: number[] = []
      for (let k = i - days; k < i; k++) {
        const move = dailyMove(s.close, k)
        if (move === null) return null
        moves.push(move)
      }
      const mean = moves.reduce((a, b) => a + b, 0) / days
      const deviation = Math.sqrt(moves.reduce((a, b) => a + (b - mean) ** 2, 0) / days)
      return now === null || deviation === 0 ? null : now / deviation
    },
    (p) => number(p, 'days', 60) + 2,
  ),
  /** Days in a row of higher closes, negative for lower ones. */
  define(
    'close-run',
    'prices',
    'days',
    (s, i) =>
      run((k) => {
        const [now, before] = [read(s.close, k), read(s.close, k - 1)]
        return now === null || before === null ? null : now - before
      }, i),
    () => 2,
  ),
  /** 0–100, with Wilder's smoothing. */
  define(
    'rsi',
    'prices',
    'index',
    (s, i, p) => {
      const closes = tail(s.close, i)
      return closes && (rsi(closes, number(p, 'period', 14)).at(-1) ?? null)
    },
    // It starts from a plain average, of which 1% is left after five periods. With fewer bars it
    // depends on how many there happen to be: 182 stocks differed at 60 days (2026-12-29).
    (p) => Math.min(SETTLED, number(p, 'period', 14) * 5 + 1),
  ),
  define('kd-k', 'prices', 'index', (s, i, p) => kdOf(s, i, p)?.k ?? null, barsOfKd),
  define('kd-d', 'prices', 'index', (s, i, p) => kdOf(s, i, p)?.d ?? null, barsOfKd),
  define(
    'band-upper',
    'prices',
    'price',
    (s, i, p) => bandOf(s, i, p, 'upper'),
    (p) => number(p, 'period', 20),
  ),
  define(
    'band-lower',
    'prices',
    'price',
    (s, i, p) => bandOf(s, i, p, 'lower'),
    (p) => number(p, 'period', 20),
  ),
  /** Volume against the average of the `days` days before. */
  define(
    'volume-times',
    'prices',
    'times',
    (s, i, p) => {
      const days = number(p, 'days', 20)
      const [now, total] = [read(s.volume, i), sum(s.volume, i - 1, days)]
      return now === null || !total ? null : now / (total / days)
    },
    (p) => number(p, 'days', 20) + 1,
  ),

  /** The average volume of `days` days, this one included, lots. */
  define(
    'average-volume',
    'prices',
    'lots',
    (s, i, p) => {
      const days = number(p, 'days', 5)
      const total = sum(s.volume, i, days)
      return total === null ? null : total / days
    },
    (p) => number(p, 'days', 5),
  ),
  /** 1 when the candlestick `pattern` ends on the day, else 0. */
  define(
    'candle',
    'prices',
    'index',
    ({ open, high, low, close }, i, p) => {
      const pattern = CANDLE_BY_ID.get(String(p.pattern))
      const found = pattern && open ? candleAt({ open, high, low, close }, i, pattern) : null
      return found === null ? null : Number(found)
    },
    (p) => CANDLE_BY_ID.get(String(p.pattern))?.bars ?? 1,
  ),

  define('relative-ratio', 'relative', 'ratio', (s, i) => read(s.ratio, i)),
  define('relative-around', 'relative', 'ratio', (s, i) => read(s.around, i)),
  define('relative-expected', 'relative', 'ratio', (s, i) => read(s.expected, i)),
  define('relative-excess', 'relative', 'ratio', (s, i) => read(s.excess, i)),
  define('relative-times', 'relative', 'times', (s, i) => read(s.times, i)),

  /** `group`: `foreign` or `trust`, for these five. */
  define('flow', 'institutional', 'lots', (s, i, p) => read(flowOf(s, p), i)),
  /** Days in a row of net buying, negative for selling. */
  define('flow-run', 'institutional', 'days', (s, i, p) => run((k) => read(flowOf(s, p), k), i)),
  /** Net of the run, lots. */
  define('flow-run-lots', 'institutional', 'lots', (s, i, p) => {
    const days = run((k) => read(flowOf(s, p), k), i)
    return days === null ? null : days === 0 ? 0 : sum(flowOf(s, p), i, size(days))
  }),
  /** The size of the run's average day against an ordinary day's. */
  define('flow-run-times', 'institutional', 'times', (s, i, p) => {
    const flow = flowOf(s, p)
    const days = run((k) => read(flow, k), i)
    if (days === null) return null
    const total = days === 0 ? 0 : sum(flow, i, size(days))
    return total === null ? null : over(size(total), size(days) * usualFlow(flow, i))
  }),
  /** The size of the day's net against an ordinary day's. */
  define('flow-times', 'institutional', 'times', (s, i, p) => {
    const net = read(flowOf(s, p), i)
    return net === null ? null : over(size(net), usualFlow(flowOf(s, p), i))
  }),
  /** The size of the day's net against the largest of the `days − 1` days before: over 1, a record. */
  define('flow-of-largest', 'institutional', 'times', (s, i, p) => {
    const flow = flowOf(s, p)
    const net = read(flow, i)
    const days = number(p, 'days', FLOW_DAYS)
    let largest = 0
    for (let k = i - days + 1; k < i; k++) {
      const value = read(flow, k)
      if (value === null) return null
      largest = Math.max(largest, size(value))
    }
    return net === null ? null : over(size(net), largest)
  }),

  define('margin-change', 'margin', 'lots', (s, i, p) =>
    balanceChange(s.balance, i, number(p, 'days', 5)),
  ),
  define('margin-change-ratio', 'margin', 'ratio', (s, i, p) => {
    const days = number(p, 'days', 5)
    const [change, before] = [balanceChange(s.balance, i, days), read(s.balance, i - days)]
    return change === null || !before ? null : change / before
  }),
  /** The size of the change over `days` days against the largest such change of the 59 days before. */
  define('margin-change-of-largest', 'margin', 'times', (s, i, p) => {
    const days = number(p, 'days', 5)
    const change = balanceChange(s.balance, i, days)
    let largest = 0
    for (let k = i - FLOW_DAYS + 1; k < i; k++) {
      const value = balanceChange(s.balance, k, days)
      if (value === null) return null
      largest = Math.max(largest, size(value))
    }
    return change === null ? null : over(size(change), largest)
  }),

  /** Net buying of each day's top branches over `days` days as a share of all trading. */
  define('broker-share', 'brokers', 'ratio', (s, i, p) => {
    const days = number(p, 'days', 5)
    const [net, volume] = [sum(s.net, i, days), sum(s.volume, i, days)]
    return net === null || !volume ? null : net / volume
  }),

  /** Weeks in a row the large holders' share rose, negative when it fell. */
  define('holder-run', 'holders', 'weeks', (s, i) =>
    run((k) => {
      const [now, before] = [read(s.major, k), read(s.major, k - 1)]
      return now === null || before === null ? null : now - before
    }, i),
  ),

  define('revenue', 'revenue', 'money', (s, i) => read(s.revenue, i)),
  /** Against the highest of the months before, at least 35 of them; fewer only compare seasons. */
  define('revenue-of-highest', 'revenue', 'times', (s, i) => {
    const now = read(s.revenue, i)
    const highest = i < 35 ? null : fold(s.revenue, i - 1, i, Math.max)
    return now === null || highest === null || highest <= 0 ? null : now / highest
  }),
]

export const METRICS: ReadonlyMap<string, Metric> = new Map(ALL.map((m) => [m.id, m]))
