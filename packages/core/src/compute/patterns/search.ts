import type { StockHistory } from '../stock-features/history'
import { barsOf, weekly, type Bars } from './bars'
import { outlineOf, type Drawing } from './outline'
import {
  chartOf,
  findOutline,
  findPattern,
  PATTERN_BY_ID,
  PATTERNS,
  type Chart,
  type FindOptions,
  type PatternMatch,
} from './patterns'

/** Below this there is nothing to see a pattern in. */
const MIN_BARS = 13

/** Up to and including the `i`-th bar. */
const upTo = ({ date, open, high, low, close, volume }: Bars, i: number): Bars => ({
  date: date.slice(0, i + 1),
  open: open.subarray(0, i + 1),
  high: high.subarray(0, i + 1),
  low: low.subarray(0, i + 1),
  close: close.subarray(0, i + 1),
  volume: volume.subarray(0, i + 1),
})

/** The charts of `stocks` as of `day`, by code; those that did not trade on it left out. */
export function chartsOn(
  stocks: ReadonlyMap<string, StockHistory>,
  day: string,
  period: 'd' | 'w' = 'd',
): Map<string, Chart> {
  const charts = new Map<string, Chart>()
  for (const [code, { prices }] of stocks) {
    const at = prices?.date.lastIndexOf(day) ?? -1
    const bars = at >= 0 && prices ? barsOf(prices) : null
    if (!bars) continue
    const known = at === bars.date.length - 1 ? bars : upTo(bars, at)
    const own = period === 'w' ? weekly(known) : known
    if (own.date.length >= MIN_BARS) charts.set(code, chartOf(own))
  }
  return charts
}

/** What a chart is compared with: a pattern by id, or a line of one's own. */
export type Shape = { kind: 'pattern'; id: string } | { kind: 'drawing'; points: Drawing }

/** Tells where a chart ends in `shape`; `null` for one that is none (an unknown id, a dot). */
export function finderOf(
  shape: Shape,
  options: FindOptions,
): ((chart: Chart) => PatternMatch | null) | null {
  if (shape.kind === 'pattern') {
    const pattern = PATTERN_BY_ID.get(shape.id)
    return pattern ? (chart) => findPattern(chart, pattern, options) : null
  }
  const outline = outlineOf(shape.points)
  return outline && ((chart) => findOutline(chart, outline, options))
}

/** Every pattern the chart ends in, by id. */
export const patternsIn = (chart: Chart, options: FindOptions): string[] =>
  PATTERNS.filter((pattern) => findPattern(chart, pattern, options)).map(({ id }) => id)

export interface Hit {
  code: string
  match: PatternMatch
}

/** Those `find` finds something in, the best first. */
export function search(
  charts: ReadonlyMap<string, Chart>,
  find: (chart: Chart) => PatternMatch | null,
): Hit[] {
  const hits: Hit[] = []
  for (const [code, chart] of charts) {
    const match = find(chart)
    if (match) hits.push({ code, match })
  }
  return hits.toSorted((a, b) => b.match.score - a.match.score)
}
