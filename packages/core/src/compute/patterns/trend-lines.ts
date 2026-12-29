import type { Bars } from './bars'
import type { Line } from './outline'

/**
 * Patterns made of straight lines along the highs and the lows: channels, triangles, wedges,
 * boxes, flags, and single lines of support or resistance. Not compared with a drawing: how often
 * a channel is touched, and where, differs from one to the next.
 */
export type Strictness = 'loose' | 'normal' | 'strict'

export type TrendShape =
  | 'box'
  | 'channel-up'
  | 'channel-down'
  | 'triangle-symmetric'
  | 'triangle-ascending'
  | 'triangle-descending'
  | 'wedge-rising'
  | 'wedge-falling'
  | 'broadening'
export type FlagShape = 'flag-up' | 'flag-down' | 'pennant-up' | 'pennant-down'
export type SingleLine = 'resistance' | 'support' | 'trend-up' | 'trend-down'

export interface Found {
  /** For ordering, 0–1. */
  score: number
  /** Index of its first bar. */
  from: number
  lines: Line[]
  /** Times the price turned at the lines. */
  touches: number
}

/** Room given around a line, against the usual. */
const ROOM: Readonly<Record<Strictness, number>> = { loose: 1.4, normal: 1, strict: 0.7 }

interface Pivot {
  i: number
  price: number
}
interface Pivots {
  highs: Pivot[]
  lows: Pivot[]
}

/**
 * Highs and lows of `from`–`to` with a move of `by` (price) on either side, in turn. The first bar
 * is none: it is where we began to look, not where the price turned.
 */
function pivotsOf({ high, low }: Bars, from: number, to: number, by: number): Pivots {
  const [highs, lows]: [Pivot[], Pivot[]] = [[], []]
  let [top, bottom] = [from, from]
  let direction = 0
  for (let i = from + 1; i <= to; i++) {
    if (high[i]! > high[top]!) top = i
    if (low[i]! < low[bottom]!) bottom = i
    if (direction >= 0 && high[top]! - low[i]! > by && top < i) {
      if (top > from) highs.push({ i: top, price: high[top]! })
      direction = -1
      bottom = i
      top = i
    } else if (direction <= 0 && high[i]! - low[bottom]! > by && bottom < i) {
      if (bottom > from) lows.push({ i: bottom, price: low[bottom]! })
      direction = 1
      top = i
      bottom = i
    }
  }
  return { highs, lows }
}

/** Least squares through the pivots, as price at a bar. */
function through(pivots: readonly Pivot[]): (i: number) => number {
  const n = pivots.length
  const meanI = pivots.reduce((sum, { i }) => sum + i, 0) / n
  const mean = pivots.reduce((sum, { price }) => sum + price, 0) / n
  let [up, across] = [0, 0]
  for (const { i, price } of pivots) {
    up += (i - meanI) * (price - mean)
    across += (i - meanI) ** 2
  }
  const slope = across > 0 ? up / across : 0
  return (i) => mean + slope * (i - meanI)
}

const extent = ({ high, low }: Bars, from: number, to: number) => {
  let [top, bottom] = [-Infinity, Infinity]
  for (let i = from; i <= to; i++) {
    if (high[i]! > top) top = high[i]!
    if (low[i]! < bottom) bottom = low[i]!
  }
  return { top, bottom, height: top - bottom }
}

const TREND_LENGTHS = [30, 45, 60, 90, 120]
/** A line that changes by less than this share of the pattern's height is level. */
const LEVEL = 0.2

function shapeOf(upper: readonly [number, number], lower: readonly [number, number]) {
  const [before, after] = [upper[0] - lower[0], upper[1] - lower[1]]
  // They have crossed, or are about to: the pattern is over.
  // One that ends below nothing is drawn through too few turns to mean anything.
  if (lower[1] <= 0 || before <= 0 || after <= Math.max(before, after) * 0.08) return null
  const height = Math.max(before, after)
  const [up, low] = [(upper[1] - upper[0]) / height, (lower[1] - lower[0]) / height]
  const [upLevel, lowLevel] = [Math.abs(up) < LEVEL, Math.abs(low) < LEVEL]
  if (after < before * 0.62) {
    if (up <= -LEVEL && low >= LEVEL) return 'triangle-symmetric'
    if (upLevel && low >= LEVEL) return 'triangle-ascending'
    if (up <= -LEVEL && lowLevel) return 'triangle-descending'
    return up > 0 ? 'wedge-rising' : 'wedge-falling'
  }
  // Only when both sides give: a channel that widens on the way down is still going down.
  if (after > before * 1.6 && up >= LEVEL && low <= -LEVEL) return 'broadening'
  // Beyond this the two are no longer side by side, and are none of these.
  if (Math.max(before, after) > Math.min(before, after) * 1.4) return null
  if (upLevel && lowLevel) return 'box'
  if (up >= LEVEL && low >= LEVEL) return 'channel-up'
  if (up <= -LEVEL && low <= -LEVEL) return 'channel-down'
  return null
}

/** Whether turns come early and late enough in `from`–`to` to draw a line over all of it. */
const spans = (turns: readonly Pivot[], from: number, to: number) =>
  turns[0]!.i - from <= (to - from) * 0.35 && to - turns.at(-1)!.i <= (to - from) * 0.4

/** The best pattern of each shape between two lines that ends at the last bar. */
export function trendShapes(
  bars: Bars,
  strictness: Strictness = 'normal',
  lengths: readonly number[] = TREND_LENGTHS,
): Map<TrendShape, Found> {
  const best = new Map<TrendShape, Found>()
  const to = bars.close.length - 1
  const room = ROOM[strictness]
  for (const length of lengths) {
    const from = to - length + 1
    if (from < 0) continue
    const { height, bottom } = extent(bars, from, to)
    if (height / bottom < 0.06) continue
    for (const share of [0.2, 0.3]) {
      const { highs, lows } = pivotsOf(bars, from, to, height * share)
      const touches = highs.length + lows.length
      if (highs.length < 2 || lows.length < 2 || touches < 5) continue
      const [upper, lower] = [through(highs), through(lows)]
      // Each side by itself: a line through turns of one half says nothing of the other, and how
      // wide the two are there would be made up.
      if ([highs, lows].some((side) => !spans(side, from, to))) continue
      const start = Math.max(highs[0]!.i, lows[0]!.i)
      const shape = shapeOf([upper(start), upper(to)], [lower(start), lower(to)])
      if (!shape) continue
      const wide = Math.max(upper(start) - lower(start), upper(to) - lower(to))
      const off = Math.max(
        ...highs.map(({ i, price }) => Math.abs(price - upper(i))),
        ...lows.map(({ i, price }) => Math.abs(price - lower(i))),
      )
      if (off > wide * 0.16 * room) continue
      const slack = wide * 0.06 * room
      const isOutside = (i: number) =>
        bars.close[i]! > upper(i) + slack || bars.close[i]! < lower(i) - slack
      // Broken out of: no longer in it.
      if (isOutside(to)) continue
      let outside = 0
      for (let i = start; i < to; i++) if (isOutside(i)) outside += 1
      if (outside > (to - start + 1) * 0.06 * room) continue
      const score = Math.min(1, 0.55 + touches * 0.05) * (1 - off / wide)
      if (score <= (best.get(shape)?.score ?? 0)) continue
      const line = (at: (i: number) => number): Line => [
        { i: start, price: at(start) },
        { i: to, price: at(to) },
      ]
      best.set(shape, { score, from: start, touches, lines: [line(upper), line(lower)] })
    }
  }
  return best
}

/** What makes a move of twelve days steep. */
const STEEP = 0.12

/**
 * A steep move, then a short rest that gives back little of it. The last bar may be of a week or
 * an hour still going on, and is smaller for it: it is only looked at for where the price is.
 */
export function flagShapes(
  bars: Bars,
  strictness: Strictness = 'normal',
  steep = STEEP,
): Map<FlagShape, Found> {
  const best = new Map<FlagShape, Found>()
  const to = bars.close.length - 1
  const room = ROOM[strictness]
  for (let rest = 7; rest <= 21; rest += 2) {
    const start = to - rest + 1
    if (start < 15) continue
    const { height } = extent(bars, start, to - 1)
    const all = (values: Float64Array) =>
      Array.from({ length: rest - 1 }, (_, k) => ({ i: start + k, price: values[start + k]! }))
    const [upper, lower] = [through(all(bars.high)), through(all(bars.low))]
    const [up, low] = [upper(to) - upper(start), lower(to) - lower(start)]
    const [now, slack] = [bars.close[to]!, height * 0.15 * room]
    // Broken out of, whichever way: the rest is over.
    if (now > upper(to) + slack || now < lower(to) - slack) continue
    const narrows = up < 0 && low > 0 && up - low < -height * 0.35
    for (const side of [1, -1] as const) {
      // The pole: from the far end of the 12 bars before to where the rest began.
      let foot = start
      for (let i = start - 12; i < start; i++) {
        if ((bars.close[i]! - bars.close[foot]!) * side < 0) foot = i
      }
      const rested = extent(bars, start, to)
      const peak = side > 0 ? extent(bars, start - 2, to).top : extent(bars, start - 2, to).bottom
      const pole = (peak - bars.close[foot]!) * side
      if (foot === start || pole / bars.close[foot]! < steep / room) continue
      // It had given much of it back before the rest: that is another move, not this one's rest.
      const { top, bottom } = extent(bars, foot, to)
      if (((side > 0 ? top : bottom) - peak) * side > pole * 0.15 * room) continue
      // How much of it the rest gives back, which is no less than the rest is high.
      if ((peak - (side > 0 ? rested.bottom : rested.top)) * side > pole * 0.45 * room) continue
      // A rest that goes on with the move is no rest.
      const drift = ((up + low) / 2) * side
      if (!narrows && drift > height * 0.15) continue
      const shape: FlagShape = `${narrows ? 'pennant' : 'flag'}-${side > 0 ? 'up' : 'down'}`
      const score = Math.max(0.5, 1 - height / pole)
      if (score <= (best.get(shape)?.score ?? 0)) continue
      const line = (at: (i: number) => number): Line => [
        { i: start, price: at(start) },
        { i: to, price: at(to) },
      ]
      const mast: Line = [
        { i: foot, price: bars.close[foot]! },
        { i: start, price: side > 0 ? upper(start) : lower(start) },
      ]
      best.set(shape, { score, from: foot, touches: 0, lines: [mast, line(upper), line(lower)] })
    }
  }
  return best
}

/**
 * One line the price has turned at three times or more and is near now: level, or rising along
 * the lows (falling along the highs), without a close beyond it since the first of them.
 */
export function singleLines(
  bars: Bars,
  strictness: Strictness = 'normal',
  length = 120,
): Map<SingleLine, Found> {
  const best = new Map<SingleLine, Found>()
  const to = bars.close.length - 1
  const from = Math.max(0, to - length + 1)
  const { height, bottom } = extent(bars, from, to)
  if (to - from < 30 || height / bottom < 0.06) return best
  const room = ROOM[strictness]
  const { highs, lows } = pivotsOf(bars, from, to, height * 0.15)
  const now = bars.close[to]!
  const touching = height * 0.05 * room
  const near = height * 0.15 * room

  const consider = (pivots: readonly Pivot[], side: 1 | -1) => {
    for (let a = 0; a < pivots.length; a++) {
      for (let b = a + 1; b < pivots.length; b++) {
        const [first, second] = [pivots[a]!, pivots[b]!]
        if (second.i - first.i < 10) continue
        const slope = (second.price - first.price) / (second.i - first.i)
        const at = (i: number) => first.price + slope * (i - first.i)
        const change = at(to) - at(from)
        const level = Math.abs(change) < height * 0.12
        const kind: SingleLine | null = level
          ? side > 0
            ? 'resistance'
            : 'support'
          : change * side < 0
            ? side > 0
              ? 'trend-down'
              : 'trend-up'
            : null
        if (!kind || (at(to) - now) * side > near || (at(to) - now) * side < -touching) continue
        const touches = pivots.filter(
          ({ i, price }) => i >= first.i && Math.abs(price - at(i)) <= touching,
        ).length
        if (touches < 3) continue
        let held = true
        for (let i = first.i; i <= to && held; i++) {
          held = (bars.close[i]! - at(i)) * side <= touching
        }
        if (!held || to - first.i < 30) continue
        const score = Math.min(1, 0.4 + touches * 0.06 + (to - first.i) / length / 5)
        if (score <= (best.get(kind)?.score ?? 0)) continue
        best.set(kind, {
          score,
          from: first.i,
          touches,
          lines: [
            [
              { i: first.i, price: at(first.i) },
              { i: to, price: at(to) },
            ],
          ],
        })
      }
    }
  }
  consider(highs, 1)
  consider(lows, -1)
  return best
}
