import type { Drawing } from '@tickside/core/compute/patterns/outline'
import { simplify } from '@tickside/core/compute/patterns/patterns'

/** Changing a line of one's own: x runs from 0 to 1 (today), y from 0 to 1. Pure. */

type Point = Drawing[number]

/** Points keep this far apart, so that each can still be taken hold of. */
const GAP = 0.03
/** A stroke shorter than this is a slip of the pointer. */
const MIN_WIDTH = 0.15
/** One this flat has no turns to compare, only the hand's tremble. */
const MIN_HEIGHT = 0.08
/** Of its height: a stroke's bends smaller than this are not meant. */
const TREMBLE = 0.07
/** More than a hand draws, or could take hold of. */
const MAX_POINTS = 40

/**
 * Of a stock's own range: its smaller swings are left out of a line taken from it. Tried on the
 * 60 most traded stocks (12/24): with every swing of 9% a quarter of two-month lines found nobody
 * else, with these one in ten, and they have some seven points to pull at instead of seventeen.
 */
const SWING = 0.22

const unit = (value: number) => Math.min(1, Math.max(0, value))

/** The ends stay at the edges, the others between their neighbours. */
export function movePoint(points: Drawing, index: number, [x, y]: Point): Drawing {
  if (!points[index]) return points
  const [before, after] = [points[index - 1], points[index + 1]]
  const at = !before ? 0 : !after ? 1 : Math.min(after[0] - GAP, Math.max(before[0] + GAP, x))
  return points.with(index, [at, unit(y)])
}

/** With one more point where there is room for it; the same line where there is none. */
export function addPoint(points: Drawing, [x, y]: Point): Drawing {
  const at = points.findIndex(([own]) => own > x)
  const [before, after] = [points[at - 1], points[at]]
  if (!before || !after || x - before[0] < GAP || after[0] - x < GAP) return points
  return points.toSpliced(at, 0, [x, unit(y)])
}

/** The ends stay: without them it is no longer the whole stretch. */
export const removePoint = (points: Drawing, index: number): Drawing =>
  index > 0 && index < points.length - 1 ? points.toSpliced(index, 1) : points

/** How high the line is at `x`. */
export function heightAt(points: Drawing, x: number): number | null {
  const at = points.findIndex(([own]) => own >= x)
  const [before, after] = [points[Math.max(0, at - 1)], points[at]]
  if (!before || !after) return null
  const along = (x - before[0]) / (after[0] - before[0] || 1)
  return before[1] + (after[1] - before[1]) * along
}

/**
 * What a pointer drew, in either direction, as a line of few points over the whole width; `null`
 * for a slip or one too flat to compare.
 */
export function fromStroke(raw: Drawing): Drawing | null {
  const [first, last] = [raw[0], raw.at(-1)]
  if (!first || !last) return null
  const forward = last[0] >= first[0]
  const onward: Point[] = []
  for (const point of raw) {
    const before = onward.at(-1)
    if (!before || (forward ? point[0] > before[0] : point[0] < before[0])) onward.push(point)
  }
  if (!forward) onward.reverse()
  const left = onward[0]![0]
  const width = onward.at(-1)![0] - left
  const heights = onward.map(([, y]) => y)
  const low = Math.min(...heights)
  const height = Math.max(...heights) - low
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return null
  const scaled = onward.map(([x, y]) => [(x - left) / width, (y - low) / height] as const)
  return simplify(scaled, TREMBLE).map(([x, y]) => [x, low + y * height] as const)
}

/** The turns that make a stock's line what it is, without the days in between. */
export const mainTurns = (points: Drawing): Drawing => simplify(points, SWING)

/** What was stored, as a line this version can use; empty for anything else. */
export function restorePoints(stored: readonly (readonly number[])[] | null | undefined): Drawing {
  const points = (stored ?? [])
    .flatMap(([x, y]): Point[] =>
      Number.isFinite(x) && Number.isFinite(y) ? [[unit(x!), unit(y!)]] : [],
    )
    .toSorted((a, b) => a[0] - b[0])
    .filter(([x], i, all) => i === 0 || x > all[i - 1]![0])
  return points.length >= 2 && points.length <= MAX_POINTS ? points : []
}
