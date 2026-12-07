import { describe, expect, it } from 'vitest'

import { lineGeometry } from './line'

const coords = (polyline: string) => polyline.split(' ').map((p) => p.split(',').map(Number))

describe('lineGeometry', () => {
  it('stretches the range to include the reference, so a series above it stays above', () => {
    const g = lineGeometry([1.2, 1.5, 1.4], 100, 30, 1, 0)!
    expect(g.min).toBe(1)
    expect(g.max).toBe(1.5)
    expect(g.referenceY).toBe(30)
    const ys = coords(g.line).map(([, y]) => y!)
    expect(ys.every((y) => y < g.referenceY)).toBe(true)
    expect(ys[1]).toBe(0)
  })

  it('places the reference between the extremes of a series that crosses it', () => {
    const g = lineGeometry([0.5, 1.5], 100, 20, 1, 0)!
    expect(g.referenceY).toBe(10)
    expect(coords(g.line)).toEqual([
      [0, 20],
      [100, 0],
    ])
  })

  it('spreads points evenly by index and draws nothing from one point', () => {
    const g = lineGeometry([1, 2, 3, 4, 5], 80, 10, 0)!
    expect(coords(g.line).map(([x]) => x)).toEqual([0, 20, 40, 60, 80])
    expect(g.x(2)).toBe(40)
    expect(lineGeometry([1], 80, 10, 0)).toBeNull()
  })
})
