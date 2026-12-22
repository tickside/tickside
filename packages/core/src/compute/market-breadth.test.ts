import { describe, expect, it } from 'vitest'

import type { MarketDay } from '../domain/market-day'
import { marketBreadth } from './market-breadth'

const DATES = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']

/** One day per date; each stock's closes in date order, `null` not traded, `undefined` not listed. */
function days(closes: Record<string, (number | null | undefined)[]>): MarketDay[] {
  return DATES.map((date, t) => {
    const rows = Object.entries(closes).filter(([, series]) => series[t] !== undefined)
    const close = Float64Array.from(rows, ([, series]) => series[t] ?? NaN)
    return {
      venue: 'tse',
      date,
      codes: rows.map(([code]) => code),
      open: close,
      high: close,
      low: close,
      close,
      volume: close,
      turnover: close,
    }
  })
}

const last = (
  closes: Parameters<typeof days>[0],
  events: Parameters<typeof marketBreadth>[1] = [],
) => marketBreadth(days(closes), events, [3]).at(-1)!

describe('marketBreadth', () => {
  it('counts each day’s stocks above, below and on their average', () => {
    const result = marketBreadth(
      days({
        '1101': [10, 11, 12, 13, 9], // MA3: 11, 12, 11.33
        '1102': [10, 10, 10, 10, 10], // on it throughout
        '1103': [30, 20, 10, 40, 50],
      }),
      [],
      [3],
    )
    expect(result.map((day) => day.lines[0])).toEqual([
      null,
      null,
      { period: 3, above: 1, below: 1, level: 1, short: 0 },
      { period: 3, above: 2, below: 0, level: 1, short: 0 },
      { period: 3, above: 1, below: 1, level: 1, short: 0 },
    ])
    expect(result.map((day) => day.moves)).toEqual([
      null,
      { up: 1, down: 1, unchanged: 1 },
      { up: 1, down: 1, unchanged: 1 },
      { up: 2, down: 0, unchanged: 1 },
      { up: 1, down: 1, unchanged: 1 },
    ])
  })

  it('adjusts for a price scale change: neither a move nor a bent average', () => {
    // A 1-for-10 split on the last day, up 2% from its reference. Unadjusted, 10.2 is far under
    // the average of 100, 100 and 10.2, and a fall.
    const closes = { '6949': [100, 100, 100, 100, 10.2] }
    const split = [{ code: '6949', date: '2026-12-18', before: 100, reference: 10 }]
    expect(last(closes)).toMatchObject({ moves: { down: 1 }, lines: [{ below: 1 }] })
    expect(last(closes, split)).toMatchObject({
      moves: { up: 1, down: 0 },
      lines: [{ above: 1, below: 0 }],
    })
  })

  it('applies several events of one stock, and none from outside the days', () => {
    const closes = { '2330': [100, 90, 90, 45, 45] }
    const events = [
      { code: '2330', date: '2026-12-15', before: 100, reference: 90 },
      { code: '2330', date: '2026-12-17', before: 90, reference: 45 },
      { code: '2330', date: '2026-01-05', before: 100, reference: 1 },
      { code: '2330', date: '2026-12-21', before: 45, reference: 1 },
      { code: '9999', date: '2026-12-17', before: 10, reference: 1 },
    ]
    const result = marketBreadth(days(closes), events, [5])
    // Every day the same price once adjusted: 100 × 0.9 × 0.5 = 45.
    expect(result.slice(1).map((day) => day.moves)).toEqual(
      Array.from({ length: 4 }, () => ({ up: 0, down: 0, unchanged: 1 })),
    )
    expect(result.at(-1)!.lines[0]).toMatchObject({ level: 1, above: 0, below: 0 })
  })

  it('carries the last close over a day without trades', () => {
    // MA3 on the last day: 20, 20 (carried), 14 → 18, so below. Skipping the day (12, 20, 14) or
    // counting it as 0 gives an average of 15.3 or 11.3.
    expect(last({ '1101': [10, 12, 20, null, 14] })).toMatchObject({
      moves: { down: 1 },
      lines: [{ below: 1, above: 0, short: 0 }],
    })
    // And 9, 9 (carried), 10 → 9.3, so above; skipping it (30, 9, 10) gives 16.3.
    expect(last({ '1101': [30, 30, 9, null, 10] })).toMatchObject({
      moves: { up: 1 },
      lines: [{ above: 1, below: 0, short: 0 }],
    })
    // The day itself without a trade is in the averages, but no move.
    expect(last({ '1101': [10, 10, 10, 13, null] })).toMatchObject({
      moves: { up: 0, down: 0, unchanged: 0 },
      lines: [{ above: 1 }],
    })
  })

  it('calls a stock without enough days short, and leaves out one no longer listed', () => {
    const result = last({
      '1101': [undefined, undefined, undefined, 10, 11],
      '1102': [10, 11, 12, undefined, undefined],
    })
    expect(result.lines[0]).toEqual({ period: 3, above: 0, below: 0, level: 0, short: 1 })
  })

  it('counts common stocks only', () => {
    const rising = [1, 2, 3, 4, 5]
    const result = last({
      '2330': rising,
      '0050': rising,
      '00679B': rising,
      '2881A': rising,
      '9105': rising,
      '910322': rising,
      '020012': rising,
    })
    expect(result.lines[0]!.above).toBe(1)
    expect(result.moves!.up).toBe(1)
  })
})
