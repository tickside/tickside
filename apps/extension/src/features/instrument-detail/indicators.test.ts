import { describe, expect, it } from 'vitest'

import type { Candle } from '@tickside/core/domain/candle'

import {
  INDICATORS,
  MAX_PANES,
  paneLayout,
  PANES,
  resolveOverlays,
  resolvePanes,
} from './indicators'

const bars: Candle[] = Array.from({ length: 80 }, (_, i) => {
  const close = 100 + Math.sin(i / 4) * 5 + i * 0.1
  return { time: i * 86_400, open: close - 1, high: close + 2, low: close - 2, close, volume: 1000 }
})

describe('indicator registry', () => {
  it('defaults to moving averages over a volume pane, ignoring unknown ids', () => {
    expect(resolveOverlays(null).map((i) => i.id)).toEqual(['ma'])
    expect(resolveOverlays(['bb', 'gone']).map((i) => i.id)).toEqual(['bb'])
    expect(resolvePanes(null).map((p) => p.def.id)).toEqual(['volume'])
    expect(resolvePanes([]).map((p) => p.def.id)).toEqual([])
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
      const pane = PANES.find((p) => p.id === id)!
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

const ids = (stored: readonly { id: string }[]) => stored.map((p) => p.id)

describe('pane layout', () => {
  const panes = resolvePanes([
    { id: 'volume', weight: 1 },
    { id: 'kd', weight: 2 },
  ])

  it('drops unknown and duplicate panes and caps the count', () => {
    const stored = ['kd', 'gone', 'kd', 'macd', 'rsi', 'volume'].map((id) => ({ id, weight: 1 }))
    expect(resolvePanes(stored).map((p) => p.def.id)).toEqual(['kd', 'macd', 'rsi'])
    expect(resolvePanes(stored)).toHaveLength(MAX_PANES)
  })

  it('adds at the bottom, refusing duplicates and a fourth pane', () => {
    expect(ids(paneLayout.add(panes, 'macd'))).toEqual(['volume', 'kd', 'macd'])
    expect(ids(paneLayout.add(panes, 'kd'))).toEqual(['volume', 'kd'])
    const full = resolvePanes(paneLayout.add(panes, 'macd'))
    expect(ids(paneLayout.add(full, 'rsi'))).toEqual(['volume', 'kd', 'macd'])
  })

  it('replaces in place keeping the height, moves and removes', () => {
    expect(paneLayout.replace(panes, 1, 'rsi')).toEqual([
      { id: 'volume', weight: 1 },
      { id: 'rsi', weight: 2 },
    ])
    expect(ids(paneLayout.replace(panes, 1, 'volume'))).toEqual(['volume', 'kd'])
    expect(ids(paneLayout.move(panes, 1, -1))).toEqual(['kd', 'volume'])
    expect(ids(paneLayout.move(panes, 0, -1))).toEqual(['volume', 'kd'])
    expect(ids(paneLayout.remove(panes, 0))).toEqual(['kd'])
  })

  it('stores new heights after a drag', () => {
    expect(paneLayout.reweigh(panes, [0.5, 1.5])).toEqual([
      { id: 'volume', weight: 0.5 },
      { id: 'kd', weight: 1.5 },
    ])
  })
})
