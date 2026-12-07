import { describe, expect, it } from 'vitest'

import { lineGeometry } from './line'

const coords = (polyline: string) => polyline.split(' ').map((p) => p.split(',').map(Number))

describe('lineGeometry', () => {
  it('stretches the range to include the reference, so a series above it stays above', () => {
    const g = lineGeometry([1.2, 1.5, 1.4], 100, 30, 1, 0)!
    expect(g.min).toBe(1)
    expect(g.max).toBe(1.5)
    expect(g.referenceY).toBe(30)
    expect(g.segments).toHaveLength(1)
    const ys = coords(g.segments[0]!).map(([, y]) => y!)
    expect(ys.every((y) => y < g.referenceY)).toBe(true)
    expect(ys[1]).toBe(0)
  })

  it('places the reference between the extremes of a series that crosses it', () => {
    const g = lineGeometry([0.5, 1.5], 100, 20, 1, 0)!
    expect(g.referenceY).toBe(10)
    expect(coords(g.segments[0]!)).toEqual([
      [0, 20],
      [100, 0],
    ])
  })

  it('spreads points evenly by index and draws nothing from one point', () => {
    const g = lineGeometry([1, 2, 3, 4, 5], 80, 10, 0)!
    expect(coords(g.segments[0]!).map(([x]) => x)).toEqual([0, 20, 40, 60, 80])
    expect(g.x(2)).toBe(40)
    expect(lineGeometry([1], 80, 10, 0)).toBeNull()
  })

  it('breaks the line at a missing point instead of bridging it or drawing a zero', () => {
    const g = lineGeometry([2, 4, null, 4, 2], 80, 10, 2, 0)!
    // The gap keeps its place on the x axis: the runs end at x 20 and resume at x 60.
    expect(g.segments.map((s) => coords(s).map(([x]) => x))).toEqual([
      [0, 20],
      [60, 80],
    ])
    // A zero would have stretched the range down to 0.
    expect(g.min).toBe(2)
  })

  it('draws a lone point between gaps as a dot, and nothing for an all-missing series', () => {
    const g = lineGeometry([null, 3, null, 1, 2], 40, 10, 1, 0)!
    expect(g.segments[0]).toBe('10.00,0.00 10.00,0.00')
    expect(g.segments).toHaveLength(2)
    expect(lineGeometry([null, null], 40, 10, 0)).toBeNull()
  })
  it('keeps a tiny move nearly flat when a smallest range is given', () => {
    // 6.52% → 6.50%: without a floor the 0.02-point step fills the whole height.
    const bare = lineGeometry([0.0652, 0.065], 100, 20, 0.0652, 0)!
    const ys = (g: typeof bare) => coords(g.segments[0]!).map(([, y]) => y!)
    expect(Math.abs(ys(bare)[1]! - ys(bare)[0]!)).toBe(20)
    const floored = lineGeometry([0.0652, 0.065], 100, 20, 0.0652, 0, 0.01)!
    expect(Math.abs(ys(floored)[1]! - ys(floored)[0]!)).toBeCloseTo(0.4, 5)
    expect(floored.max - floored.min).toBeCloseTo(0.01, 10)
  })
})
