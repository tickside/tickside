import { describe, expect, it } from 'vitest'

import type { Bars } from '@tickside/core/compute/patterns/bars'

import { drawnOf, firstShown, layoutChart } from './mini-chart'

const bars = (
  closes: readonly number[],
  volume: readonly number[] = closes.map(() => 1),
): Bars => ({
  date: closes.map((_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`),
  open: Float64Array.from(closes, (close, i) => closes[i - 1] ?? close),
  high: Float64Array.from(closes, (close, i) => Math.max(close, closes[i - 1] ?? close)),
  low: Float64Array.from(closes, (close, i) => Math.min(close, closes[i - 1] ?? close)),
  close: Float64Array.from(closes),
  volume: Float64Array.from(volume),
})
const NONE = { lines: [], level: [] }
const BOX = { left: 0, right: 100, top: 0, bottom: 50 }

describe('firstShown', () => {
  it('leaves some of what came before the shape, and never starts before the first bar', () => {
    expect(firstShown(120, { from: 80 })).toBe(68)
    expect(firstShown(42, { from: 2 })).toBe(0)
    expect(firstShown(200, null)).toBe(140)
    expect(firstShown(30, null)).toBe(0)
  })
})

describe('layoutChart', () => {
  it('spreads what is shown over the box, the dearest at the top', () => {
    const { candles, high, low } = layoutChart(bars([99, 10, 20, 15]), 2, NONE, BOX)
    // The bars left out do not count for the scale: the first shown opened at 10.
    expect([high, low]).toEqual([20, 10])
    expect(candles.map(({ x }) => x)).toEqual([25, 75])
    expect(candles[0]).toMatchObject({ high: 0, low: 50, open: 50, close: 0, up: true })
    expect(candles[1]).toMatchObject({ close: 25, up: false })
  })

  it('puts a line on the bars it is of, and makes room for one that runs above them', () => {
    const line = [
      { i: 1, price: 10 },
      { i: 2, price: 30 },
    ]
    const { lines, candles, high } = layoutChart(
      bars([20, 10, 20]),
      1,
      { lines: [line], level: [] },
      BOX,
    )
    expect(high).toBe(30)
    expect(lines[0]).toEqual([
      { x: candles[0]!.x, y: 50 },
      { x: candles[1]!.x, y: 0 },
    ])
  })

  it('leaves out the volume of days that cannot be compared', () => {
    const below = { left: 0, right: 100, top: 60, bottom: 80 }
    const { volumes } = layoutChart(bars([10, 11, 12], [Number.NaN, 50, 100]), 0, NONE, BOX, below)
    expect(volumes.map(({ top }) => top)).toEqual([70, 60])
  })

  it('stands still when nothing moved', () => {
    const { candles } = layoutChart(bars([10, 10]), 0, NONE, BOX)
    expect(candles.every(({ close }) => Number.isFinite(close))).toBe(true)
  })

  it('drops the bodies when bars have no room for them', () => {
    const many = bars(Array.from({ length: 80 }, (_, i) => i + 1))
    expect(layoutChart(many, 0, NONE, BOX).body).toBe(0)
    expect(layoutChart(many, 60, NONE, BOX).body).toBeGreaterThan(1)
  })
})

const edge = (from: number, to: number) => [
  { i: 2, price: from },
  { i: 9, price: to },
]

describe('drawnOf', () => {
  const [upper, lower] = [edge(20, 18), edge(10, 12)]
  const stage = { way: 'down', price: 12.3, gap: 0.01, past: 0 } as const

  it('draws the edge that completes it once, on to the last bar', () => {
    const line = [lower[0]!, { i: 10, price: 12.3 }]
    expect(drawnOf({ lines: [upper, lower], stage: { ...stage, line } })).toEqual({
      lines: [upper],
      level: line,
    })
  })

  it('leaves the outline of a drawn one whole, though the level begins on it', () => {
    const outline = [...edge(20, 10), { i: 10, price: 19 }]
    const line = [outline[0]!, { i: 10, price: 20 }]
    expect(drawnOf({ lines: [outline], stage: { ...stage, line } })).toEqual({
      lines: [outline],
      level: line,
    })
    expect(drawnOf({ lines: [outline], stage: null })).toEqual({ lines: [outline], level: [] })
    expect(drawnOf(null)).toEqual({ lines: [], level: [] })
  })

  it('makes room for a level above every bar', () => {
    const level = [
      { i: 0, price: 40 },
      { i: 1, price: 40 },
    ]
    const layout = layoutChart(bars([20, 10]), 0, { lines: [], level }, BOX)
    expect(layout.high).toBe(40)
    expect(layout.level.map(({ y }) => y)).toEqual([0, 0])
  })
})
