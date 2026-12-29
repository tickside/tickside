import { describe, expect, it } from 'vitest'

import type { Candle, CandlePeriod } from '../domain/candle'
import type { DividendPayout } from '../domain/fundamentals'

import { rescaleCandles, rescalesOf, type ScaleSources } from './price-scale'

const timeZone = 'Asia/Taipei'
const at = (date: string) => Date.parse(`${date}T13:30:00+08:00`) / 1000
const bar = (date: string, open: number, high: number, low: number, close: number): Candle => ({
  time: at(date),
  open,
  high,
  low,
  close,
  volume: 7,
})
const flat = (date: string, close: number) => bar(date, close, close, close, close)
const payout = (
  { cash, stock }: { cash?: [string, number]; stock?: [string, number] },
  previousClose: number | null = null,
): DividendPayout => ({
  fiscalYear: '2025',
  period: 'FY',
  upcoming: false,
  cash: cash
    ? {
        exDate: cash[0],
        amount: cash[1],
        payDate: null,
        recoveryDays: null,
        recoveryExpired: false,
      }
    : null,
  stock: stock ? { exDate: stock[0], amount: stock[1], payDate: null } : null,
  previousClose,
  cashYield: null,
})
const event = (date: string, before: number, reference: number, code = '2330') => ({
  code,
  date,
  before,
  reference,
})
const find = (
  sources: Partial<ScaleSources>,
  bars: Candle[],
  { period = 'd' }: { period?: CandlePeriod } = {},
) =>
  rescalesOf('2330', { record: null, changes: [], payouts: [], ...sources }, bars, {
    period,
    timeZone,
  })

describe('rescalesOf', () => {
  const days = [flat('2026-07-01', 90), flat('2026-07-02', 100), flat('2026-07-03', 80)]

  it('works a dividend out from the close before it, as the exchange does', () => {
    // (100 − 4) ÷ 1.2: 4 in cash and 200 shares for 1,000.
    const both = payout({ cash: ['2026-07-03', 4], stock: ['2026-07-03', 2] })
    expect(find({ payouts: [both] }, days)).toEqual([{ date: '2026-07-03', factor: 0.8 }])
    // The source's own close is used where it has it, and two payouts of a day are one change.
    const [one] = find(
      {
        payouts: [payout({ cash: ['2026-07-03', 4] }, 50), payout({ cash: ['2026-07-03', 1] }, 50)],
      },
      days,
    )
    expect(one!.factor).toBeCloseTo(0.9)
  })

  it('takes the close of the week or month before for one of these', () => {
    const months = [flat('2026-05-29', 50), flat('2026-06-30', 100), flat('2026-07-31', 80)]
    const [one] = find({ payouts: [payout({ cash: ['2026-07-16', 10] })] }, months, { period: 'm' })
    expect(one!.factor).toBeCloseTo(0.9)
  })

  it('leaves out what is still to come, and what is from before the first candle', () => {
    const payouts = [payout({ cash: ['2026-07-04', 4] }), payout({ cash: ['2020-07-01', 4] })]
    expect(find({ payouts }, days)).toEqual([])
    expect(find({ payouts }, [...days, flat('2026-07-04', 76)])).toHaveLength(1)
    // Before the open of an ex day its week has none of the new prices either.
    const weeks = [flat('2026-06-26', 100), flat('2026-07-03', 100)]
    expect(find({ payouts }, weeks, { period: 'w' })).toEqual([])
  })

  it('goes by the reports of the exchange where they reach, and by the rest beyond', () => {
    const record = {
      from: '2026-07-02',
      to: '2026-07-10',
      events: [event('2026-07-03', 100, 95), event('2026-07-03', 100, 50, '1101')],
    }
    const payouts = [
      // Reported, with new shares sold besides.
      payout({ cash: ['2026-07-03', 4] }),
      // Within the reports, which have no such day.
      payout({ cash: ['2026-07-06', 4] }),
      // On the last day the exchange may be late.
      payout({ cash: ['2026-07-10', 8] }),
    ]
    const changes = [
      event('2026-07-02', 90, 9),
      event('2026-07-01', 100, 200),
      event('2026-07-01', 1, 3, '1101'),
    ]
    const later = [...days, flat('2026-07-09', 80), flat('2026-07-10', 72)]
    expect(find({ record, payouts, changes }, later)).toEqual([
      { date: '2026-07-01', factor: 2 },
      { date: '2026-07-03', factor: 0.95 },
      { date: '2026-07-10', factor: 0.9 },
    ])
  })

  it('counts a dividend once that a reduction of the day has in it', () => {
    const changes = [event('2026-07-03', 100, 190)]
    const payouts = [payout({ cash: ['2026-07-03', 5] })]
    expect(find({ changes, payouts }, days)).toEqual([{ date: '2026-07-03', factor: 1.9 }])
  })

  it('counts both of two changes reported for a day', () => {
    const events = [event('2026-07-03', 100, 50), event('2026-07-03', 100, 90)]
    const [one] = find({ record: { from: '2026-01-01', to: '2026-12-29', events } }, days)
    expect(one!.factor).toBeCloseTo(0.45)
  })
})

describe('rescaleCandles', () => {
  it('puts the days before each change on the scale of the last one', () => {
    const days = [flat('2026-07-01', 100), flat('2026-07-02', 90), flat('2026-07-03', 45)]
    const { candles, factors } = rescaleCandles(days, 'd', timeZone, [
      { date: '2026-07-02', factor: 0.9 },
      { date: '2026-07-03', factor: 0.5 },
    ])
    expect(candles.map(({ close }) => close)).toEqual([45, 45, 45])
    expect(factors).toEqual([0.45, 0.5, 1])
    expect(candles.map(({ volume }) => volume)).toEqual([7, 7, 7])
  })

  it('puts a morning before a change apart from the one after, in minutes', () => {
    const [before, after] = [flat('2026-07-02', 100), flat('2026-07-03', 90)]
    const { candles } = rescaleCandles([before, after], '5m', timeZone, [
      { date: '2026-07-03', factor: 0.9 },
    ])
    expect(candles.map(({ close }) => close)).toEqual([90, 90])
  })

  it('splits a week that a change falls within', () => {
    // Wednesday 07-08 goes ex by a tenth: up to 110 before, down to 85 after.
    const weeks = [flat('2026-07-03', 100), bar('2026-07-10', 100, 110, 85, 88)]
    const down = rescaleCandles(weeks, 'w', timeZone, [{ date: '2026-07-08', factor: 0.9 }])
    expect(down.candles[0]).toMatchObject({ open: 90, close: 90 })
    expect(down.candles[1]).toMatchObject({ open: 90, high: 99, low: 85, close: 88 })
    expect(down.factors).toEqual([0.9, 1])
    // A reduction, from 10 to 100: the low was before and the high after.
    const reduced = [flat('2026-07-03', 10), bar('2026-07-10', 10, 105, 9, 101)]
    const up = rescaleCandles(reduced, 'w', timeZone, [{ date: '2026-07-08', factor: 10 }])
    expect(up.candles[1]).toMatchObject({ open: 100, high: 105, low: 90, close: 101 })
  })

  it('takes a week or month whose first day it is as wholly after it', () => {
    const week = [flat('2026-07-03', 100), bar('2026-07-10', 90, 92, 88, 91)]
    const monday = rescaleCandles(week, 'w', timeZone, [{ date: '2026-07-06', factor: 0.9 }])
    expect(monday.candles.map(({ open }) => open)).toEqual([90, 90])
    // The first of August is a Saturday.
    const month = [flat('2026-07-31', 100), bar('2026-08-31', 90, 92, 88, 91)]
    const first = rescaleCandles(month, 'm', timeZone, [{ date: '2026-08-03', factor: 0.9 }])
    expect(first.candles.map(({ open }) => open)).toEqual([90, 90])
  })

  it('knows a week that opened after a halt, on the new scale already', () => {
    // 0050 as traded, halted from 2025-06-11 and split 1 to 4 on Wednesday the 18th.
    const weeks = [
      bar('2025-06-10', 184, 189.5, 183.9, 188.65),
      bar('2025-06-20', 47.5, 47.72, 46.69, 47.03),
    ]
    const split = [{ date: '2025-06-18', factor: 47.16 / 188.65 }]
    const { candles } = rescaleCandles(weeks, 'w', timeZone, split)
    expect(candles[1]).toMatchObject({ open: 47.5, high: 47.72, low: 46.69, close: 47.03 })
    expect(candles[0]!.close).toBeCloseTo(47.16)
    // And a reduction, in months.
    const months = [flat('2026-10-30', 25.5), bar('2026-11-30', 52, 57, 48, 50)]
    const reduced = [{ date: '2026-11-30', factor: 52.04 / 25.5 }]
    const up = rescaleCandles(months, 'm', timeZone, reduced)
    expect(up.candles[1]).toMatchObject({ open: 52, high: 57, low: 48, close: 50 })
    expect(up.candles[0]!.close).toBeCloseTo(52.04)
  })

  it('keeps every candle whole, whatever falls together', () => {
    const months = [flat('2026-06-30', 100), bar('2026-07-31', 100, 104, 40, 42)]
    const { candles, factors } = rescaleCandles(months, 'm', timeZone, [
      { date: '2026-07-01', factor: 0.98 },
      { date: '2026-07-16', factor: 0.5 },
      { date: '2026-07-20', factor: 0.9 },
    ])
    expect(factors[0]).toBeCloseTo(0.441)
    expect(candles[1]!.open).toBeCloseTo(45)
    for (const { open, high, low, close } of candles) {
      expect(high).toBeGreaterThanOrEqual(Math.max(open, close))
      expect(low).toBeLessThanOrEqual(Math.min(open, close))
    }
  })
})
