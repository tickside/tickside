import { describe, expect, it } from 'vitest'

import type { Candle } from '@/domain/candle'

import { INDICATORS, resolveOverlays, resolvePane } from './indicators'

const bars: Candle[] = Array.from({ length: 80 }, (_, i) => {
  const close = 100 + Math.sin(i / 4) * 5 + i * 0.1
  return { time: i * 86_400, open: close - 1, high: close + 2, low: close - 2, close, volume: 1000 }
})

describe('indicator registry', () => {
  it('defaults to moving averages and no sub-chart, ignoring unknown ids', () => {
    expect(resolveOverlays(null).map((i) => i.id)).toEqual(['ma'])
    expect(resolveOverlays(['bb', 'gone']).map((i) => i.id)).toEqual(['bb'])
    expect(resolvePane(null)).toBeNull()
    expect(resolvePane('kd')?.placement).toBe('pane')
  })

  it.each(INDICATORS.map((i) => [i.id, i] as const))(
    '%s returns series aligned with the bars, with unique ids',
    (_, indicator) => {
      const lines = indicator.compute(bars)
      expect(lines.length).toBeGreaterThan(0)
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length)
      for (const line of lines) {
        expect(line.values).toHaveLength(bars.length)
        expect(line.values.at(-1)).toEqual(expect.any(Number))
      }
    },
  )

  it('gives each moving average its next-bar deduction', () => {
    const [ma5] = resolveOverlays(['ma'])[0]!.compute(bars)
    expect(ma5!.deduction).toBe(bars.at(-5)!.close)
  })

  it('keeps oscillators inside their declared range', () => {
    for (const id of ['kd', 'rsi']) {
      const pane = resolvePane(id)!
      for (const line of pane.compute(bars)) {
        for (const value of line.values) {
          if (value === null) continue
          expect(value).toBeGreaterThanOrEqual(pane.range!.min)
          expect(value).toBeLessThanOrEqual(pane.range!.max)
        }
      }
    }
  })
})
