import type { Bars } from './bars'
import type { Line } from './outline'
import {
  chartOf,
  findPattern,
  type Chart,
  type FindOptions,
  type Pattern,
  type PatternMatch,
} from './patterns'

/**
 * How far along a pattern is (docs/decisions/0031): the price that completes it, how far the close
 * is from there, and since when it has been past it. Nothing here says what comes after.
 */
export interface Stage {
  /** Up through the price, or down. */
  way: 'up' | 'down'
  /** On the last bar; as the closes given, adjusted for what went ex since. */
  price: number
  /** What it is on every bar from where the pattern makes it, up to the last. */
  line: Line
  /** Still to go, as a share of the close; negative once past it. */
  gap: number
  /** Closes in a row past it, the last included; 0 while it is not. */
  past: number
}

export type Way = Stage['way']
/** Which way goes with it, but for one still on its way: it may not be known yet. */
export type StageKind = 'forming' | `${'near' | 'past'}-${Way}`
/** With no more than this to go it is close: less than an ordinary day's move of many stocks. */
export const NEAR = 0.03
export function kindOf({ past, gap, way }: Stage): StageKind {
  if (past > 0) return `past-${way}`
  return gap <= NEAR ? `near-${way}` : 'forming'
}

/** A match, and how far along it is; `null` where nothing completes it. */
export interface StagedMatch extends PatternMatch {
  stage: Stage | null
}

/** Whether a pattern has stages at all: a V or a flight of stairs is completed at no price. */
export const hasStages = ({ drawn, neck }: Pattern) => !drawn || neck !== undefined

/** `at`: where the price of the line between two points is on bar `i`, also beyond them. */
const at = ([a, b]: Line, i: number) =>
  a!.i === b!.i ? a!.price : a!.price + ((b!.price - a!.price) * (i - a!.i)) / (b!.i - a!.i)

function stageAt({ close }: Pick<Bars, 'close'>, level: Line, way: Way): Stage {
  const last = close.length - 1
  const side = way === 'up' ? 1 : -1
  const isPast = (i: number) => (close[i]! - at(level, i)) * side > 0
  let past = 0
  while (last - past > level[0]!.i && isPast(last - past)) past += 1
  const price = at(level, last)
  return {
    way,
    price,
    line: [level[0]!, { i: last, price }],
    gap: ((price - close[last]!) / close[last]!) * side,
    past,
  }
}

/**
 * The line a drawn pattern is completed at. By every close there, not only the points its line is
 * drawn through: a higher one next to them has not been passed yet.
 */
function necklineOf({ neck }: Pattern, points: Line, { close }: Bars): Line | null {
  if (!neck) return null
  const [side, last] = [neck.way === 'up' ? 1 : -1, close.length - 1]
  const furthest = (from: number, to: number): Line[number] => {
    let best = from
    for (let i = from; i <= to; i++) if ((close[i]! - close[best]!) * side > 0) best = i
    return { i: best, price: close[best]! }
  }
  const flat = (one: Line[number]): Line => [one, { ...one, i: last }]
  if (neck.by === 'rim') {
    const from = points[0]!.i
    return flat(furthest(from, from + Math.floor((last - from) * RIM)))
  }
  const turns = points.flatMap(({ price }, k) => {
    const [before, after] = [points[k - 1], points[k + 1]]
    const isTurn =
      before && after && (price - before.price) * side > 0 && (price - after.price) * side > 0
    return isTurn ? [furthest(before.i, after.i)] : []
  })
  if (turns.length === 0) return null
  if (neck.by === 'line' && turns.length === 2) return turns
  return flat(turns.reduce((far, one) => ((one.price - far.price) * side > 0 ? one : far)))
}
/** The part of a bowl that is its rim. */
const RIM = 1 / 8

/** The stage of a pattern found ending at the last bar; `null` for one that is completed nowhere. */
export function stageOf(chart: Chart, pattern: Pattern, match: PatternMatch): Stage | null {
  const { bars } = chart
  if (pattern.drawn) {
    const level = necklineOf(pattern, match.lines[0]!, bars)
    return level && stageAt(bars, level, pattern.neck!.way)
  }
  const sides = sidesOf(pattern, match).map(([way, level]) => stageAt(bars, level, way))
  return sides.toSorted((a, b) => a.gap - b.gap)[0] ?? null
}

/** The lines it can be left through, and which way. */
function sidesOf({ neck }: Pattern, { lines }: Pick<PatternMatch, 'lines'>): [Way, Line][] {
  if (lines.length === 1) return neck ? [[neck.way, lines[0]!]] : []
  const [upper, lower] = [lines.at(-2)!, lines.at(-1)!]
  // Drawn on past where they meet, there is no more between them to have left.
  if (upper.at(-1)!.price <= lower.at(-1)!.price) return []
  const all: [Way, Line][] = [
    ['up', upper],
    ['down', lower],
  ]
  return neck ? all.filter(([way]) => way === neck.way) : all
}

/** So many bars ago at most: a pattern left longer ago is no news. */
export const JUST_LEFT = 5

/**
 * A pattern of lines the price was in within the last few bars and has since closed out of, as it
 * is then no longer found (`trend-lines.ts`): with its lines drawn on to the last bar.
 */
export function findLeft(
  chart: Chart,
  pattern: Pattern,
  options: FindOptions = {},
): { match: PatternMatch; stage: Stage } | null {
  if (pattern.drawn || findPattern(chart, pattern, options)) return null
  const last = chart.bars.close.length - 1
  for (let ago = 1; ago <= JUST_LEFT; ago++) {
    const match = findPattern(earlier(chart, ago), pattern, options)
    if (!match) continue
    const lines = match.lines.map((line): Line => {
      const isMast = match.lines.length === 3 && line === match.lines[0]
      return isMast ? line : [line[0]!, { i: last, price: at(line, last) }]
    })
    const [stage] = sidesOf(pattern, { lines })
      .map(([way, level]) => stageAt(chart.bars, level, way))
      .filter(({ past }) => past > 0)
    return stage ? { match: { ...match, lines }, stage } : null
  }
  return null
}

/** The pattern where the last bar is still in it, or has just left it. */
export function findStaged(
  chart: Chart,
  pattern: Pattern,
  options: FindOptions = {},
): StagedMatch | null {
  const match = findPattern(chart, pattern, options)
  if (match) return { ...match, stage: stageOf(chart, pattern, match) }
  const left = findLeft(chart, pattern, options)
  return left && { ...left.match, stage: left.stage }
}

const before = new WeakMap<Chart, Map<number, Chart>>()
/** The same chart so many bars ago; kept, as every pattern of lines asks for the same. */
function earlier(chart: Chart, ago: number): Chart {
  const known = before.get(chart) ?? new Map<number, Chart>()
  before.set(chart, known)
  let own = known.get(ago)
  if (!own) {
    const { date, open, high, low, close, volume } = chart.bars
    const n = close.length - ago
    own = chartOf({
      // All of them: nothing here goes by the date, and a copy for every chart is tens of MB.
      date,
      open: open.subarray(0, n),
      high: high.subarray(0, n),
      low: low.subarray(0, n),
      close: close.subarray(0, n),
      volume: volume.subarray(0, n),
    })
    known.set(ago, own)
  }
  return own
}
