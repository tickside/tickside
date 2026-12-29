import { periodKey, type Candle, type DailyHistory } from '../../domain/candle'
import { zonedClock } from '../../domain/market'
import { adjusted } from '../stock-features/history'
import { barsOf, weekly } from './bars'
import type { Line } from './outline'
import {
  chartOf,
  optionsOf,
  PATTERNS,
  type Chart,
  type Pattern,
  type PatternPeriod,
} from './patterns'
import { MIN_BARS } from './search'
import { findStaged, type StagedMatch } from './stage'
import type { Strictness } from './trend-lines'

/**
 * What patterns one security is in, for its own chart (docs/decisions/0031「單一個股」): found on
 * adjusted prices as 選股 finds them, and drawn on a chart of prices as traded.
 */
export interface OwnPattern {
  pattern: Pattern
  match: StagedMatch
}

export interface OwnPatterns {
  /** As it was looked at, on the price scale of its last bar. */
  chart: Chart
  /** The last bar gone by: `YYYY-MM-DD`, in minutes `YYYY-MM-DD HH:mm`. */
  last: string
  /** The nearest to being completed first; single lines, which most stocks have, after the rest. */
  found: readonly OwnPattern[]
  /** A match's line at each candle of the chart, at the prices the chart has; `null` beside it. */
  trace: (line: Line) => (number | null)[]
  /** The candle of the chart that a match's bar `i` is. */
  candleAt: (i: number) => number
}

export interface OwnChart {
  period: PatternPeriod
  timeZone: string
  /** On the chart, oldest first, the last perhaps still forming. */
  shown: readonly Candle[]
  /** To go by, all of them over: those of the chart, or for weeks the days they are made of. */
  finished: readonly Candle[]
  /** The changes of the price scale, as far as known. */
  rescales: DailyHistory['rescales']
  strictness: Strictness
}

const twoDigits = (n: number) => String(n).padStart(2, '0')

/** Close to its price or past it comes before what has a way to go, and that before no price. */
const togo = ({ match: { stage } }: OwnPattern) =>
  stage === null ? Infinity : stage.past > 0 ? 0 : stage.gap
const isLine = ({ pattern }: OwnPattern) => (pattern.group === 'line' ? 1 : 0)

/** `null` with too few bars to see anything in. */
export function ownPatterns({
  period,
  timeZone,
  shown,
  finished,
  rescales,
  strictness,
}: OwnChart): OwnPatterns | null {
  const inDays = period === 'd' || period === 'w'
  const dated = ({ time }: Candle) => {
    const { date, minutes } = zonedClock(new Date(time * 1000), timeZone)
    // Ordered as text, also against the plain date of an ex-dividend.
    return inDays
      ? date
      : `${date} ${twoDigits(Math.floor(minutes / 60))}:${twoDigits(minutes % 60)}`
  }
  const prices = adjusted(
    {
      date: finished.map(dated),
      open: finished.map((bar) => bar.open),
      high: finished.map((bar) => bar.high),
      low: finished.map((bar) => bar.low),
      close: finished.map((bar) => bar.close),
      volume: finished.map((bar) => bar.volume),
    },
    rescales,
  )
  const known = barsOf(prices)
  if (!known) return null
  const bars = period === 'w' ? weekly(known) : known
  if (bars.date.length < MIN_BARS) return null

  const factors = new Map(
    prices.date.map((date, i) => [date, prices.close[i]! / prices.traded![i]!] as const),
  )
  // A week of the chart may be dated by its first day, or by a last one not over yet.
  const keyOf = (date: string) => (period === 'w' ? periodKey(date, 'w') : date)
  const places = new Map(shown.map((bar, i) => [keyOf(dated(bar)), i] as const))
  const place = bars.date.map((date) => places.get(keyOf(date)) ?? -1)

  const chart = chartOf(bars)
  const options = optionsOf(period, strictness)
  const found = PATTERNS.flatMap((pattern): OwnPattern[] => {
    const match = findStaged(chart, pattern, options)
    return match ? [{ pattern, match }] : []
  })
  return {
    chart,
    last: bars.date.at(-1)!,
    found: found.toSorted(
      (a, b) => isLine(a) - isLine(b) || togo(a) - togo(b) || b.match.score - a.match.score,
    ),
    trace: (line) => {
      const values = shown.map((): number | null => null)
      line.forEach((end, k) => {
        const start = line[k - 1] ?? end
        for (let i = start.i; i <= end.i; i++) {
          const along = end.i === start.i ? 1 : (i - start.i) / (end.i - start.i)
          const price = start.price + (end.price - start.price) * along
          if (place[i]! >= 0) values[place[i]!] = price / factors.get(bars.date[i]!)!
        }
      })
      return values
    },
    candleAt: (i) => Math.max(0, place[i] ?? 0),
  }
}
