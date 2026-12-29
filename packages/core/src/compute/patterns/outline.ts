import type { Bars } from './bars'

/**
 * Whether a stretch of closes looks like a drawn line, whatever its height and length: how well
 * the two go together as a whole, and each swing of the line against the stock's own swing there.
 * The whole alone cannot tell a cup with its handle from a V (docs/plans/screening.md).
 */

/** Left to right in 0–1, height in 0–1; the right edge is the last bar. */
export type Drawing = readonly (readonly [x: number, y: number])[]
/** A stretch of a chart to draw over the bars: bar index and price. */
export type Line = readonly { i: number; price: number }[]

/** Both are compared at this many points. */
const POINTS = 40
/** How far from where it was drawn a turn may be, in points. */
const SLACK = 5
/** A line turns where it goes back by more than this share of its height. */
const TURN = 0.12
/** Below this the whole is too unlike for the swings to matter. */
export const FLOOR = 0.5
/** A stretch that hardly moved looks like anything once stretched to full height. */
const MIN_MOVE = 0.08

export interface Outline {
  heights: Float64Array
  /** Points where it turns, with both ends. */
  turns: readonly number[]
}

function toUnit(values: Float64Array): Float64Array {
  let [low, high] = [Infinity, -Infinity]
  for (const value of values) {
    if (value < low) low = value
    if (value > high) high = value
  }
  const height = high - low || 1
  return values.map((value) => (value - low) / height)
}

function turnsOf(heights: Float64Array): number[] {
  const turns = [0]
  let [direction, extreme] = [0, 0]
  for (let i = 1; i < heights.length; i++) {
    const [now, best, first] = [heights[i]!, heights[extreme]!, heights[0]!]
    if (direction >= 0 && now > best) {
      extreme = i
      if (direction === 0 && now - first > TURN) direction = 1
    } else if (direction <= 0 && now < best) {
      extreme = i
      if (direction === 0 && first - now > TURN) direction = -1
    } else if (direction !== 0 && (best - now) * direction > TURN) {
      turns.push(extreme)
      direction = -direction
      extreme = i
    }
  }
  if (turns.at(-1) !== heights.length - 1) turns.push(heights.length - 1)
  return turns
}

/** `null` for less than a line: under two points, or no width or height. */
export function outlineOf(drawing: Drawing): Outline | null {
  const points = drawing.toSorted((a, b) => a[0] - b[0])
  const [first, last] = [points[0], points.at(-1)]
  if (!first || !last || last[0] - first[0] <= 0) return null
  const raw = new Float64Array(POINTS)
  let k = 0
  for (let i = 0; i < POINTS; i++) {
    const x = first[0] + ((last[0] - first[0]) * i) / (POINTS - 1)
    while (k < points.length - 2 && points[k + 1]![0] < x) k++
    const [a, b] = [points[k]!, points[k + 1]!]
    const along = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0] || 1)))
    raw[i] = a[1] + (b[1] - a[1]) * along
  }
  if (raw.every((value) => value === raw[0])) return null
  const heights = toUnit(raw)
  return { heights, turns: turnsOf(heights) }
}

/** The last `length` bars at the points a drawing is compared at. */
export interface Stretch {
  length: number
  /** Index of its first bar. */
  from: number
  heights: Float64Array
}

export function stretchOf({ close }: Pick<Bars, 'close'>, length: number): Stretch | null {
  const from = close.length - length
  if (from < 0) return null
  const own = close.subarray(from)
  let [low, high] = [Infinity, -Infinity]
  for (const price of own) {
    if (price < low) low = price
    if (price > high) high = price
  }
  if (!(high / low - 1 >= MIN_MOVE)) return null
  const reach = Math.max(0, (length / POINTS - 1) / 2)
  const raw = new Float64Array(POINTS)
  for (let i = 0; i < POINTS; i++) {
    const x = (i * (length - 1)) / (POINTS - 1)
    let [total, count] = [0, 0]
    for (let j = Math.max(0, Math.ceil(x - reach)); j <= Math.min(length - 1, x + reach); j++) {
      total += own[j]!
      count += 1
    }
    const at = Math.min(Math.floor(x), length - 2)
    raw[i] = count > 0 ? total / count : own[at]! * (1 - (x - at)) + own[at + 1]! * (x - at)
  }
  return { length, from, heights: toUnit(raw) }
}

function correlation(a: Float64Array, b: Float64Array): number {
  let [meanA, meanB] = [0, 0]
  for (let i = 0; i < POINTS; i++) {
    meanA += a[i]! / POINTS
    meanB += b[i]! / POINTS
  }
  let [both, ownA, ownB] = [0, 0, 0]
  for (let i = 0; i < POINTS; i++) {
    const [x, y] = [a[i]! - meanA, b[i]! - meanB]
    both += x * y
    ownA += x * x
    ownB += y * y
  }
  return ownA > 0 && ownB > 0 ? both / Math.sqrt(ownA * ownB) : 0
}

/** How alike the two are, 0–1, and the points where the stock makes the line's turns. */
export function likeness(
  { heights, turns }: Outline,
  stock: Float64Array,
  floor = FLOOR,
): { score: number; turns: number[] } | null {
  const whole = correlation(heights, stock)
  if (whole < floor) return null
  const last = POINTS - 1
  const found = [0]
  let [missed, drawn] = [0, 0]
  for (let k = 1; k < turns.length; k++) {
    const swing = heights[turns[k]!]! - heights[turns[k - 1]!]!
    const before = found[k - 1]!
    let at = last
    if (k < turns.length - 1) {
      at = Math.max(turns[k]!, before + 1)
      const end = Math.min(last - 1, turns[k]! + SLACK)
      for (let i = Math.max(before + 1, turns[k]! - SLACK); i <= end; i++) {
        if (swing > 0 ? stock[i]! > stock[at]! : stock[i]! < stock[at]!) at = i
      }
    }
    missed += Math.abs(stock[at]! - stock[before]! - swing)
    drawn += Math.abs(swing)
    found.push(at)
  }
  return { score: Math.max(0, (whole + 1 - missed / drawn) / 2), turns: found }
}

/** How far apart the two are on average: tells a V from a bowl, which turn at the same place. */
export const distance = (a: Float64Array, b: Float64Array) =>
  a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length

/** The stock's own path smoothed, for a drawing that bends rather than turns. */
export function curveThrough({ close }: Pick<Bars, 'close'>, { from, length }: Stretch): Line {
  const steps = 8
  const reach = Math.max(1, Math.round(length / steps / 2))
  return Array.from({ length: steps + 1 }, (_, k) => {
    const i = from + Math.round((k * (length - 1)) / steps)
    const own = close.subarray(Math.max(from, i - reach), i + reach + 1)
    return { i, price: own.reduce((sum, price) => sum + price, 0) / own.length }
  })
}

/** The line through the stock's own turns, on its closes: a point is worth several bars. */
export function lineThrough(
  { close }: Pick<Bars, 'close'>,
  { from, length }: Stretch,
  turns: readonly number[],
): Line {
  const near = Math.max(1, Math.ceil(length / POINTS / 2))
  const at = turns.map((turn) => from + Math.round((turn * (length - 1)) / (POINTS - 1)))
  let before = from
  return at.map((bar, k) => {
    if (k === 0 || k === at.length - 1) return { i: bar, price: close[bar]! }
    const high = close[bar]! > (close[at[k - 1]!]! + close[at[k + 1]!]!) / 2
    let best = bar
    // Between its neighbours: turns that are close must not change places.
    const [first, last] = [Math.max(before + 1, bar - near), Math.min(at[k + 1]! - 1, bar + near)]
    for (let i = first; i <= last; i++) {
      if (high ? close[i]! > close[best]! : close[i]! < close[best]!) best = i
    }
    before = best
    return { i: best, price: close[best]! }
  })
}
