import { bollinger, cci, kd, macd, rsi } from '../indicators'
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
   * difference. A recent listing may be told from fewer. `than`: the number it is compared with,
   * which is as far as a run has to be followed.
   */
  reach: (params: Params, than?: number) => number
}

const define = <D extends DatasetId>(
  id: string,
  data: D,
  unit: Unit,
  at: (series: Series<D>, i: number, params: Params) => number | null,
  reach: Metric['reach'] = () => 1,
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
const read = (column: Column | undefined, i: number): number | null => {
  const value = i < 0 ? null : column?.[i]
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
/** Days before the one asked about that need no lines of their own. */
const EARLIER = 25
type Lines<Line extends string> = Readonly<Record<Line, readonly (number | null)[]>>
/**
 * Lines that carry on from bar to bar, worked out once for all of a stock's bars: a condition looks
 * at several days of them in a row, and at two lines on each. Only the last are kept, as stocks are
 * gone through one by one. They start anew after a missing value, `bars` counting from there; and
 * no further back than it takes for them to settle.
 */
function carried<Line extends string>(
  columnsOf: (series: Series<'prices'>) => readonly Column[],
  linesOf: (values: readonly number[][], params: Params) => Lines<Line>,
  settledIn: (params: Params) => number,
) {
  let kept: {
    series: Series<'prices'>
    key: string
    /** Where the lines start, the first bar they can be asked about, and the end. */
    from: number
    first: number
    to: number
    lines: Lines<Line>
  }
  return (series: Series<'prices'>, i: number, params: Params, line: Line) => {
    const key = JSON.stringify(params)
    if (kept?.series !== series || kept.key !== key || i < kept.first || i >= kept.to) {
      const columns = columnsOf(series)
      const isWhole = (k: number) => columns.every((column) => read(column, k) !== null)
      if (i < 0 || !isWhole(i)) return null
      let [from, to] = [i, i + 1]
      const least = Math.max(0, i - settledIn(params) - EARLIER)
      while (from > least && isWhole(from - 1)) from--
      const isStart = from === 0 || !isWhole(from - 1)
      const first = isStart ? from : i - EARLIER
      while (to < series.date.length && isWhole(to)) to++
      const values = columns.map((column) => {
        const own: number[] = []
        for (let k = from; k < to; k++) own.push(column[k]!)
        return own
      })
      kept = { series, key, from, first, to, lines: linesOf(values, params) }
    }
    const value = kept.lines[line][i - kept.from]
    return value == null ? null : { value, bars: i - kept.from + 1 }
  }
}
const kdLines = carried<'k' | 'd'>(
  ({ high, low, close }) => [high, low, close],
  ([high, low, close], p) => kd(high!, low!, close!, number(p, 'period', 9)),
  // Each bar takes away a third of what it started from: after sixty nothing is left of it.
  (p) => number(p, 'period', 9) + 60,
)
function kdOf(s: Series<'prices'>, i: number, params: Params, line: 'k' | 'd') {
  const point = kdLines(s, i, params, line)
  return point && point.bars >= barsOfKd(params) ? point.value : null
}
const macdSlots = (p: Params) =>
  [number(p, 'fast', 12), number(p, 'slow', 26), number(p, 'signal', 9)] as const
/** Of the average it starts from, less than a thousandth is left after so many bars. */
const barsOfMacd = (params: Params) => {
  const [, slow, signal] = macdSlots(params)
  return Math.min(SETTLED, slow * 5 + signal)
}
const macdLines = carried<'dif' | 'macd'>(
  ({ close }) => [close],
  ([close], p) => macd(close!, ...macdSlots(p)),
  barsOfMacd,
)
function macdOf(s: Series<'prices'>, i: number, params: Params, line: 'dif' | 'macd') {
  // Both lines from one set of numbers, whichever of them a condition gives for the one.
  const [fast, slow, signal] = macdSlots(params)
  const value = macdLines(s, i, { fast, slow, signal }, line)?.value ?? null
  // Prices that stand still leave float dust, which would be on one side of zero.
  return value !== null && size(value) <= (read(s.close, i) ?? 0) * 1e-9 ? 0 : value
}
/** The highest and the lowest of `days` bars, the `i`-th included. */
function rangeOf(s: Series<'prices'>, i: number, params: Params) {
  const days = number(params, 'days', YEAR)
  const [high, low] = [read(s.high, i), read(s.low, i)]
  const [highest, lowest] = [best(s.high, i, days, Math.max), best(s.low, i, days, Math.min)]
  if (high === null || low === null || highest === null || lowest === null) return null
  return { high: Math.max(high, highest), low: Math.min(low, lowest) }
}
const barsOfRange = (params: Params) => number(params, 'days', YEAR)
function averageOf(column: Column, i: number, days: number): number | null {
  const total = sum(column, i, days)
  return total === null ? null : total / days
}
const AVERAGES = { short: 5, middle: 20, long: 60 } as const
const averagesOf = (params: Params) =>
  Object.entries(AVERAGES).map(([key, days]) => number(params, key, days))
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

const shareOf = (part: Column | undefined, whole: Column | undefined, i: number) => {
  const [some, all] = [read(part, i), read(whole, i)]
  return some === null || !all ? null : some / all
}

const daysOf = (p: Params) => number(p, 'days', 5)
/** How what is still open, bought on margin or sold short, has changed over `days` days. */
function changesOf(kind: 'margin' | 'short'): Metric[] {
  const balanceOf = ({ balance, rest }: Series<'margin'>) =>
    kind === 'margin' ? balance : (rest?.short ?? [])
  const change = (s: Series<'margin'>, i: number, days: number) =>
    balanceChange(balanceOf(s), i, days)
  return [
    define(
      `${kind}-change`,
      'margin',
      'lots',
      (s, i, p) => change(s, i, daysOf(p)),
      (p) => daysOf(p) + 1,
    ),
    /** Infinite from nothing at all: most stocks have none sold short, and then some. */
    define(
      `${kind}-change-ratio`,
      'margin',
      'ratio',
      (s, i, p) => {
        const days = daysOf(p)
        const [more, before] = [change(s, i, days), read(balanceOf(s), i - days)]
        return more === null || before === null ? null : over(more, before)
      },
      (p) => daysOf(p) + 1,
    ),
    /** The size of the change against the largest such change of the 59 days before. */
    define(
      `${kind}-change-of-largest`,
      'margin',
      'times',
      (s, i, p) => {
        const days = daysOf(p)
        const now = change(s, i, days)
        let largest = 0
        for (let k = i - FLOW_DAYS + 1; k < i; k++) {
          const value = change(s, k, days)
          if (value === null) return null
          largest = Math.max(largest, size(value))
        }
        return now === null ? null : over(size(now), largest)
      },
      (p) => FLOW_DAYS + daysOf(p),
    ),
    /** Days in a row it grew, negative when it shrank. */
    define(
      `${kind}-run`,
      'margin',
      'days',
      (s, i) => run((k) => change(s, k, 1), i),
      (_, than = 1) => size(than) + 1,
    ),
  ]
}

const ALL: readonly Metric[] = [
  define('close', 'prices', 'price', (s, i) => read(s.close, i)),
  /** What it changed hands at that day, though the price scale changed since. */
  define('traded-close', 'prices', 'price', (s, i) => read(s.traded ?? s.close, i)),
  define('high', 'prices', 'price', (s, i) => read(s.high, i)),
  define('low', 'prices', 'price', (s, i) => read(s.low, i)),
  /** The average close of `days` days, this one included. */
  define(
    'ma',
    'prices',
    'price',
    (s, i, p) => averageOf(s.close, i, number(p, 'days', 20)),
    (p) => number(p, 'days', 20),
  ),
  /** The high to pass for a new high of `days` days. */
  define(
    'prior-high',
    'prices',
    'price',
    (s, i, p) => best(s.high, i, number(p, 'days', 60), Math.max),
    (p) => number(p, 'days', 60),
  ),
  define(
    'prior-low',
    'prices',
    'price',
    (s, i, p) => best(s.low, i, number(p, 'days', 60), Math.min),
    (p) => number(p, 'days', 60),
  ),
  define(
    'change',
    'prices',
    'ratio',
    (s, i) => dailyMove(s.close, i),
    () => 2,
  ),
  /** Against the close `days` days earlier. */
  define(
    'change-over',
    'prices',
    'ratio',
    (s, i, p) => {
      const [now, before] = [read(s.close, i), read(s.close, i - number(p, 'days', 5))]
      return now === null || !before ? null : now / before - 1
    },
    (p) => number(p, 'days', 5) + 1,
  ),
  /** How far the day's prices kept clear of the day before's, negative for below; 0 if they met. */
  define(
    'gap',
    'prices',
    'ratio',
    (s, i) => {
      const [high, low] = [read(s.high, i), read(s.low, i)]
      const [above, below] = [read(s.high, i - 1), read(s.low, i - 1)]
      if (high === null || low === null || !above || !below) return null
      return low > above ? low / above - 1 : high < below ? high / below - 1 : 0
    },
    () => 2,
  ),
  /** The close against the average of `days` days (乖離率). */
  define(
    'bias',
    'prices',
    'ratio',
    (s, i, p) => {
      const [close, average] = [read(s.close, i), averageOf(s.close, i, number(p, 'days', 20))]
      return close === null || !average ? null : close / average - 1
    },
    (p) => number(p, 'days', 20),
  ),
  /** How far apart the averages of `short`, `middle` and `long` days are, against the lowest. */
  define(
    'ma-spread',
    'prices',
    'ratio',
    (s, i, p) => {
      const averages = averagesOf(p).map((days) => averageOf(s.close, i, days))
      if (averages.some((one) => !one)) return null
      const values = averages.map(Number)
      return Math.max(...values) / Math.min(...values) - 1
    },
    (p) => Math.max(...averagesOf(p)),
  ),
  /** The close against the highest and the lowest price of `days` days, this one included. */
  define(
    'from-high',
    'prices',
    'ratio',
    (s, i, p) => {
      const [close, range] = [read(s.close, i), rangeOf(s, i, p)]
      return close === null || !range?.high ? null : close / range.high - 1
    },
    barsOfRange,
  ),
  define(
    'from-low',
    'prices',
    'ratio',
    (s, i, p) => {
      const [close, range] = [read(s.close, i), rangeOf(s, i, p)]
      return close === null || !range?.low ? null : close / range.low - 1
    },
    barsOfRange,
  ),
  /** Where the close is between those two: 0 at the lowest, 1 at the highest. */
  define(
    'range-place',
    'prices',
    'ratio',
    (s, i, p) => {
      const [close, range] = [read(s.close, i), rangeOf(s, i, p)]
      if (close === null || !range || range.high === range.low) return null
      return (close - range.low) / (range.high - range.low)
    },
    barsOfRange,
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
  define('kd-k', 'prices', 'index', (s, i, p) => kdOf(s, i, p, 'k'), barsOfKd),
  define('kd-d', 'prices', 'index', (s, i, p) => kdOf(s, i, p, 'd'), barsOfKd),
  define('macd-dif', 'prices', 'price', (s, i, p) => macdOf(s, i, p, 'dif'), barsOfMacd),
  define('macd-signal', 'prices', 'price', (s, i, p) => macdOf(s, i, p, 'macd'), barsOfMacd),
  define(
    'cci',
    'prices',
    'index',
    (s, i, p) => {
      const period = number(p, 'period', 14)
      const [high, low] = [tail(s.high, i, period), tail(s.low, i, period)]
      const close = tail(s.close, i, period)
      return high && low && close && (cci(high, low, close, period).at(-1) ?? null)
    },
    (p) => number(p, 'period', 14),
  ),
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
    (s, i, p) => averageOf(s.volume, i, number(p, 'days', 5)),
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

  /** `group`: `foreign` or `trust`, for these; `total` too for `flow-share`. */
  define('flow', 'institutional', 'lots', (s, i, p) => read(flowOf(s, p), i)),
  /** Days in a row of net buying, negative for selling. */
  define(
    'flow-run',
    'institutional',
    'days',
    (s, i, p) => run((k) => read(flowOf(s, p), k), i),
    (_, than = 1) => Math.max(1, size(than)),
  ),
  /** Net of the run, lots. */
  define('flow-run-lots', 'institutional', 'lots', (s, i, p) => {
    const days = run((k) => read(flowOf(s, p), k), i)
    return days === null ? null : days === 0 ? 0 : sum(flowOf(s, p), i, size(days))
  }),
  /** The size of the run's average day against an ordinary day's. */
  define(
    'flow-run-times',
    'institutional',
    'times',
    (s, i, p) => {
      const flow = flowOf(s, p)
      const days = run((k) => read(flow, k), i)
      if (days === null) return null
      const total = days === 0 ? 0 : sum(flow, i, size(days))
      return total === null ? null : over(size(total), size(days) * usualFlow(flow, i))
    },
    () => FLOW_DAYS,
  ),
  /** The size of the day's net against an ordinary day's. */
  define(
    'flow-times',
    'institutional',
    'times',
    (s, i, p) => {
      const net = read(flowOf(s, p), i)
      return net === null ? null : over(size(net), usualFlow(flowOf(s, p), i))
    },
    () => FLOW_DAYS,
  ),
  /** The size of the day's net against the largest of the `days − 1` days before: over 1, a record. */
  define(
    'flow-of-largest',
    'institutional',
    'times',
    (s, i, p) => {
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
    },
    (p) => number(p, 'days', FLOW_DAYS),
  ),

  /** Net of `days` days as a share of all trading in them; negative for selling. */
  define(
    'flow-share',
    'institutional',
    'ratio',
    (s, i, p) => {
      if (!s.exact) return null
      const days = number(p, 'days', 5)
      const { foreign, trust, total } = s.exact
      const own = p.group === 'total' ? total : p.group === 'trust' ? trust : foreign
      const [net, volume] = [sum(own, i, days), sum(s.exact.volume, i, days)]
      return net === null || !volume ? null : net / volume
    },
    (p) => number(p, 'days', 5),
  ),

  define('foreign-holding', 'ownership', 'ratio', (s, i) => read(s.foreign, i)),
  /** Of all shares, how much more they hold than `days` days earlier: 0.01 for a point. */
  define(
    'foreign-holding-change',
    'ownership',
    'ratio',
    (s, i, p) => balanceChange(s.foreign, i, number(p, 'days', 5)),
    (p) => number(p, 'days', 5) + 1,
  ),

  ...(['margin', 'short'] as const).flatMap(changesOf),
  /** How much of what may be bought on margin, or sold short, is. */
  define('margin-use', 'margin', 'ratio', (s, i) => shareOf(s.balance, s.rest?.limit, i)),
  define('short-use', 'margin', 'ratio', (s, i) => shareOf(s.rest?.short, s.rest?.shortLimit, i)),
  /** 0 while no more may be. */
  define('margin-limit', 'margin', 'lots', (s, i) => read(s.rest?.limit, i)),
  define('short-limit', 'margin', 'lots', (s, i) => read(s.rest?.shortLimit, i)),
  /** 1 when it may be bought on margin, or sold short, else 0. */
  define('marginable', 'margin', 'index', (s, i) => read(s.rest?.marginable, i)),
  define('shortable', 'margin', 'index', (s, i) => read(s.rest?.shortable, i)),
  /** 券資比. */
  define('short-to-margin', 'margin', 'ratio', (s, i) => {
    const [short, balance] = [read(s.rest?.short, i), read(s.balance, i)]
    return short === null || balance === null ? null : over(short, balance)
  }),
  define('margin-offset', 'margin', 'lots', (s, i) => read(s.rest?.offset, i)),

  /** Day trades of `days` days as a share of all trading in them. */
  define(
    'day-trade-share',
    'dayTrades',
    'ratio',
    (s, i, p) => {
      const days = number(p, 'days', 1)
      const [traded, volume] = [sum(s.lots, i, days), sum(s.volume, i, days)]
      return traded === null || !volume ? null : traded / volume
    },
    (p) => number(p, 'days', 1),
  ),
  /** The average of `days` days, this one included. */
  define(
    'day-trade-lots',
    'dayTrades',
    'lots',
    (s, i, p) => averageOf(s.lots, i, number(p, 'days', 1)),
    (p) => number(p, 'days', 1),
  ),
  /** 1 when it may be day-traded, else 0. */
  define('day-trade-allowed', 'dayTrades', 'index', (s, i) => read(s.allowed, i)),

  /** Net buying of each day's top branches over `days` days as a share of all trading. */
  define(
    'broker-share',
    'brokers',
    'ratio',
    (s, i, p) => {
      const days = number(p, 'days', 5)
      const [net, volume] = [sum(s.net, i, days), sum(s.volume, i, days)]
      return net === null || !volume ? null : net / volume
    },
    (p) => number(p, 'days', 5),
  ),
  /** Days in a row the top branches bought more than they sold, negative when they sold more. */
  define(
    'broker-run',
    'brokers',
    'days',
    (s, i) => run((k) => read(s.net, k), i),
    (_, than = 1) => Math.max(1, size(than)),
  ),

  /** Weeks in a row the large holders' share rose, negative when it fell. */
  define(
    'holder-run',
    'holders',
    'weeks',
    (s, i) => run((k) => balanceChange(s.major, k, 1), i),
    (_, than = 1) => Math.max(1, size(than)) + 1,
  ),
  /** What they hold of the shares there are. */
  define('holder-share', 'holders', 'ratio', (s, i) => read(s.major, i)),
  /** How much more of them than `weeks` weeks before, in points. */
  define(
    'holder-change',
    'holders',
    'ratio',
    (s, i, p) => balanceChange(s.major, i, number(p, 'weeks', 4)),
    (p) => number(p, 'weeks', 4) + 1,
  ),

  define('pe', 'valuation', 'times', (s, i) => read(s.pe, i)),
  define('pb', 'valuation', 'times', (s, i) => read(s.pb, i)),
  define('dividend-yield', 'valuation', 'ratio', (s, i) => read(s.dividendYield, i)),
  /** Of the last four quarters, on the equity there is now. */
  define('roe', 'valuation', 'ratio', (s, i) => read(s.roe, i)),
  /** The last four quarters' EPS against that of the four before. */
  define('eps-growth', 'earnings', 'ratio', (s, i) => read(s.growth, i)),
  /** 1 when those four made a profit and the four before a loss, else 0. */
  define('eps-turned', 'earnings', 'index', (s, i) => read(s.turned, i)),
  define('revenue-mom', 'sales', 'ratio', (s, i) => read(s.mom, i)),
  define('revenue-yoy', 'sales', 'ratio', (s, i) => read(s.yoy, i)),
  define('revenue-ytd-yoy', 'sales', 'ratio', (s, i) => read(s.ytdYoy, i)),
  define('eps-ytd', 'report', 'price', (s, i) => read(s.eps, i)),
  define('gross-margin', 'report', 'ratio', (s, i) => read(s.grossMargin, i)),
  define('operating-margin', 'report', 'ratio', (s, i) => read(s.operatingMargin, i)),
  define('net-margin', 'report', 'ratio', (s, i) => read(s.netMargin, i)),
  define('debt-ratio', 'report', 'ratio', (s, i) => read(s.debtRatio, i)),
  define('current-ratio', 'report', 'ratio', (s, i) => read(s.currentRatio, i)),
  define('market-cap', 'size', 'money', (s, i) => read(s.marketCap, i)),
  define('capital', 'size', 'money', (s, i) => read(s.capital, i)),
  define('price-to-sales', 'worth', 'times', (s, i) => read(s.priceToSales, i)),

  define('revenue', 'revenue', 'money', (s, i) => read(s.revenue, i)),
  /** Against the highest of the months before, at least 35 of them; fewer only compare seasons. */
  define('revenue-of-highest', 'revenue', 'times', (s, i) => {
    const now = read(s.revenue, i)
    const highest = i < 35 ? null : fold(s.revenue, i - 1, i, Math.max)
    return now === null || highest === null || highest <= 0 ? null : now / highest
  }),
]

export const METRICS: ReadonlyMap<string, Metric> = new Map(ALL.map((m) => [m.id, m]))
