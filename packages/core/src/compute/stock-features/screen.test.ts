import { describe, expect, it } from 'vitest'

import type { MarketDay } from '../../domain/market-day'
import { backtest, isSignal, type BacktestResult } from './backtest'
import type { StockHistory } from './history'
import { marketHistories, screen } from './screen'

const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

/** One exchange's days from each code's closes; `NaN` for no trade. */
const market = (closes: Record<string, number[]>): MarketDay[] => {
  const codes = Object.keys(closes)
  return Array.from({ length: closes[codes[0]!]!.length }, (_, n) => {
    const column = Float64Array.from(codes, (code) => closes[code]![n]!)
    return {
      venue: 'tse',
      date: dateOf(n),
      codes,
      open: column,
      high: column,
      low: column,
      close: column,
      volume: column,
      turnover: column,
    }
  })
}
const flat = (n: number, last: number) => [...Array.from({ length: n - 1 }, () => 100), last]
const rose = { feature: 'above-ma', slots: { days: 20 } }

describe('screen', () => {
  it('tells those that meet the condition from those it cannot tell of', () => {
    const days = market({
      1101: flat(30, 110),
      1102: flat(30, 90),
      1103: flat(30, NaN),
      1104: [...Array.from({ length: 25 }, () => NaN), 100, 100, 100, 100, 110],
      '0050': flat(30, 110),
    })
    expect(screen(marketHistories(days, []), dateOf(29), rose)).toEqual({
      date: dateOf(29),
      codes: ['1101'],
      unknown: ['1103', '1104'],
    })
    // Not knowing is not meeting the opposite either.
    expect(screen(marketHistories(days, []), dateOf(29), { not: rose }).codes).toEqual(['1102'])
  })

  it('adjusts each stock by its own events, and joins other data in one question', () => {
    const days = market({ 1101: flat(30, 96), 1102: flat(30, 96) })
    const event = { code: '1101', date: dateOf(29), before: 100, reference: 95 }
    const histories = marketHistories(days, [event])
    expect(screen(histories, dateOf(29), rose).codes).toEqual(['1101'])
    const bought = { all: [rose, { feature: 'foreign-buy-run' }] }
    const flows = (nets: number[]): StockHistory => ({
      institutional: { date: [27, 28, 29].map(dateOf), foreign: nets, trust: [0, 0, 0] },
    })
    expect(screen(histories, dateOf(29), bought, () => flows([5, 5, 5])).codes).toEqual(['1101'])
    expect(screen(histories, dateOf(29), bought, () => flows([5, -5, 5])).codes).toEqual([])
    expect(screen(histories, dateOf(29), bought).unknown).toEqual(['1101'])
  })
})

/** `n` stocks drifting together; one in ten jumps above its average and then gains `after`. */
const drifting = (after: number): StockHistory[] =>
  Array.from({ length: 40 }, (__, s) => {
    const close: number[] = []
    for (let i = 0; i < 80; i++) {
      const jumps = s % 10 === 0 && i === 40 + s
      const gains = s % 10 === 0 && i > 41 + s && i <= 46 + s
      const step = 1.001 * (jumps ? 1.1 : 1) * (gains ? 1 + after : 1)
      close.push((close[i - 1] ?? 100) * step)
    }
    const date = close.map((_, i) => dateOf(i))
    return { prices: { date, high: close, low: close, close, volume: close } }
  })

describe('backtest', () => {
  const days = Array.from({ length: 80 }, (_, i) => dateOf(i))
  const jumped = { metric: 'change', op: '>' as const, than: 0.05 }

  it('measures what followed over the market’s own mean, from the close of the day after', () => {
    const [result] = backtest(drifting(0.01), days, jumped, [5])
    expect(result).toMatchObject({ horizon: 5, events: 4, days: 4 })
    const gained = 1.001 ** 5 * (1.01 ** 5 - 1)
    // The one that gained is itself a fortieth of the market.
    expect(result!.excess).toBeCloseTo((gained * 39) / 40, 6)
    expect(backtest(drifting(0), days, jumped, [5])[0]!.excess).toBeCloseTo(0, 9)
  })

  it('finds nothing in a condition every stock meets, though one of them soars', () => {
    const everyone = drifting(0.05).map((history): StockHistory => ({
      ...history,
      institutional: { date: days, foreign: days.map((_, i) => (i < 40 ? -1 : 1)), trust: [] },
    }))
    const [result] = backtest(everyone, days, { metric: 'flow', op: '>', than: 0 }, [5])
    expect(result).toMatchObject({ events: 40, days: 1 })
    expect(result!.excess).toBeCloseTo(0, 9)
  })

  it('calls a signal only what beats chance and cost, before and since', () => {
    const good: BacktestResult = {
      horizon: 5,
      events: 900,
      days: 200,
      excess: 0.02,
      halves: [0.03, 0.01],
      t: 3.5,
    }
    const judge = (over: Partial<BacktestResult>) => isSignal({ ...good, ...over })
    expect(judge({})).toBe(true)
    expect(judge({ excess: -0.02, halves: [-0.03, -0.01], t: -3.5 })).toBe(true)
    expect(judge({ t: 2.5 })).toBe(false)
    expect(judge({ excess: 0.004, halves: [0.004, 0.004] })).toBe(false)
    expect(judge({ halves: [0.05, -0.01] })).toBe(false)
    expect(judge({ days: 30 })).toBe(false)
  })
})
