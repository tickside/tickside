import { describe, expect, it } from 'vitest'

import { baselineGeometry, indexAt } from './baseline'

const coords = (polyline: string) => polyline.split(' ').map((p) => p.split(',').map(Number))

describe('baselineGeometry', () => {
  it('keeps zero inside the range, so an all-short series sits below the line', () => {
    const g = baselineGeometry([-100, -50, -80], 100, 20, 0)!
    expect(g.zeroY).toBe(0)
    // Every point is below the zero line (larger y), the least short one highest.
    const ys = coords(g.line).map(([, y]) => y!)
    expect(ys.every((y) => y > g.zeroY)).toBe(true)
    expect(ys[1]).toBeLessThan(ys[0]!)
    expect(ys[0]).toBe(20)
  })

  it('places zero between the extremes of a series that crosses it', () => {
    const g = baselineGeometry([-25, 75], 100, 20, 0)!
    expect(g.zeroY).toBe(15)
    expect(coords(g.line)).toEqual([
      [0, 20],
      [100, 0],
    ])
  })

  it('closes the area along the zero line from the first to the last x', () => {
    const g = baselineGeometry([10, 20, 30], 90, 30, 0)!
    const area = coords(g.area)
    expect(area[0]).toEqual([0, g.zeroY])
    expect(area.at(-1)).toEqual([90, g.zeroY])
    expect(area).toHaveLength(5)
  })

  it('draws nothing from fewer than two points', () => {
    expect(baselineGeometry([5], 100, 20)).toBeNull()
  })
})

describe('indexAt', () => {
  it('snaps to the nearest point and clamps outside the chart', () => {
    expect(indexAt(0, 250)).toBe(0)
    expect(indexAt(1, 250)).toBe(249)
    expect(indexAt(0.5, 3)).toBe(1)
    expect(indexAt(0.24, 3)).toBe(0)
    expect(indexAt(-0.2, 3)).toBe(0)
    expect(indexAt(1.4, 3)).toBe(2)
  })
})
