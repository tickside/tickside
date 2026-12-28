import { describe, expect, it } from 'vitest'

import type { Drawing } from '@tickside/core/compute/patterns/outline'
import { recognise } from '@tickside/core/compute/patterns/patterns'

import {
  addPoint,
  fromStroke,
  heightAt,
  mainTurns,
  movePoint,
  removePoint,
  restorePoints,
} from './drawing'

const VEE: Drawing = [
  [0, 1],
  [0.5, 0],
  [1, 0.8],
]

describe('movePoint', () => {
  it('keeps the ends at the edges and the others in order', () => {
    expect(movePoint(VEE, 0, [0.4, 0.5])[0]).toEqual([0, 0.5])
    expect(movePoint(VEE, 2, [0.2, 1.7])[2]).toEqual([1, 1])
    // Pulled past its neighbour it stops short of it.
    const [, middle] = movePoint(VEE, 1, [1.4, 0.3])
    expect(middle![0]).toBeLessThan(1)
    expect(middle![0]).toBeGreaterThan(0.9)
    expect(middle![1]).toBe(0.3)
  })
})

describe('addPoint', () => {
  it('goes between its neighbours, and nowhere without room', () => {
    expect(addPoint(VEE, [0.75, 0.9])).toEqual([
      [0, 1],
      [0.5, 0],
      [0.75, 0.9],
      [1, 0.8],
    ])
    expect(addPoint(VEE, [0.51, 0.5])).toBe(VEE)
    expect(addPoint([], [0.5, 0.5])).toEqual([])
  })
})

it('takes out a turning point but not an end', () => {
  expect(removePoint(VEE, 1)).toEqual([
    [0, 1],
    [1, 0.8],
  ])
  expect(removePoint(VEE, 0)).toBe(VEE)
  expect(removePoint(VEE, 2)).toBe(VEE)
})

it('tells how high the line is between two points', () => {
  expect(heightAt(VEE, 0.25)).toBeCloseTo(0.5)
  expect(heightAt(VEE, 1)).toBeCloseTo(0.8)
  expect(heightAt([], 0.5)).toBeNull()
})

/** A hand's line through `turns`, trembling. */
const stroke = (turns: Drawing, tremble = 0.01): Drawing =>
  turns.slice(1).flatMap(([x, y], k) => {
    const [a, b] = turns[k]!
    return Array.from({ length: 20 }, (_, i) => {
      const t = (i + (k === turns.length - 2 ? 1 : 0)) / 20
      return [a + (x - a) * t, b + (y - b) * t + (i % 2 ? tremble : -tremble)] as const
    })
  })

describe('fromStroke', () => {
  const double: Drawing = [
    [0.2, 0.8],
    [0.35, 0.2],
    [0.5, 0.5],
    [0.65, 0.2],
    [0.8, 0.8],
  ]

  it('keeps the turns that were meant and spreads them over the whole width', () => {
    const line = fromStroke(stroke(double))!
    expect(line).toHaveLength(5)
    expect(line[0]![0]).toBe(0)
    expect(line.at(-1)![0]).toBe(1)
    expect(line[2]![0]).toBeCloseTo(0.5, 1)
    // As high as it was drawn, not stretched to the pad's edges.
    expect(line[1]![1]).toBeCloseTo(0.2, 1)
    expect(recognise(line)?.pattern.id).toBe('double-bottom')
  })

  it('takes a stroke from right to left for the same line', () => {
    expect(fromStroke(stroke(double).toReversed())).toEqual(fromStroke(stroke(double)))
  })

  it('refuses a slip, and a line too flat to compare', () => {
    expect(fromStroke([[0.5, 0.5]])).toBeNull()
    expect(
      fromStroke(
        stroke([
          [0.5, 0.1],
          [0.6, 0.9],
        ]),
      ),
    ).toBeNull()
    expect(
      fromStroke(
        stroke([
          [0.1, 0.5],
          [0.9, 0.52],
        ]),
      ),
    ).toBeNull()
  })
})

it('takes the main turns of a stock’s line, not every swing in it', () => {
  const line: Drawing = [
    [0, 1],
    [0.2, 0.5],
    [0.3, 0.62],
    [0.5, 0],
    [0.7, 0.4],
    [0.75, 0.3],
    [1, 0.9],
  ]
  expect(mainTurns(line)).toEqual([line[0], line[3], line[6]])
})

describe('restorePoints', () => {
  it('reads a stored line back, in order and inside the pad', () => {
    expect(
      restorePoints([
        [1, 0.8],
        [0, 3],
        [0.5, 0],
      ]),
    ).toEqual(VEE)
  })

  it('gives nothing for one it cannot use', () => {
    expect(restorePoints(null)).toEqual([])
    expect(restorePoints([[0.5, 0.5]])).toEqual([])
    expect(restorePoints([[0], [1]])).toEqual([])
  })
})
