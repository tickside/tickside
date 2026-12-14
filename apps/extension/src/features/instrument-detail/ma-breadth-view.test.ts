import { describe, expect, it } from 'vitest'

import {
  aboveShare,
  breadthRows,
  formatShare,
  historyDays,
  historyRows,
  shortDate,
} from './ma-breadth-view'

const lines = (a5: number, b5: number, a20 = 537, b20 = 1455, a60 = 227, b60 = 1770) => [
  { period: 5 as const, above: a5, below: b5 },
  { period: 20 as const, above: a20, below: b20 },
  { period: 60 as const, above: a60, below: b60 },
]
const PERIODS = [5, 20, 60] as const

describe('aboveShare', () => {
  it('divides by above plus below of that line, not by a common total', () => {
    // 2026-12-14's counts (12/11 close): the three lines' totals are 1971, 1992 and 1997.
    expect(aboveShare({ above: 381, below: 1590 })).toBeCloseTo(381 / 1971, 10)
    expect(aboveShare({ above: 537, below: 1455 })).toBeCloseTo(537 / 1992, 10)
  })

  it('has no reading when neither side has a stock, rather than 0%', () => {
    expect(aboveShare({ above: 0, below: 0 })).toBeNull()
    expect(aboveShare({ above: 0, below: 12 })).toBe(0)
  })
})

describe('formatShare', () => {
  it('rounds from 10% up, keeps a decimal under, and marks a missing reading', () => {
    expect([0.2696, 0.1137, 0.034, 0.0004, 0, 1, null].map(formatShare)).toEqual([
      '27%',
      '11%',
      '3.4%',
      '<0.1%',
      '0%',
      '100%',
      '—',
    ])
  })
})

describe('breadthRows', () => {
  it('splits each bar by its own share, and draws no split without a reading', () => {
    const rows = breadthRows([
      { period: 5, above: 1, below: 3 },
      { period: 20, above: 0, below: 0 },
    ])
    expect(rows.map((r) => [r.label, r.share, r.width])).toEqual([
      ['5日線', 0.25, '25%'],
      ['20日線', null, null],
    ])
  })
})

describe('shortDate', () => {
  it('drops the year only inside the given one', () => {
    expect(shortDate('2026-12-01', '2026')).toBe('12/1')
    expect(shortDate('2025-12-31', '2026')).toBe('2025/12/31')
  })
})

describe('historyRows', () => {
  const records = [
    { date: '2026-12-11', lines: lines(381, 1590) }, // the day on screen above
    { date: '2026-12-10', lines: lines(500, 1500) },
    { date: '2026-12-07', lines: lines(1000, 1000) }, // 12/8 and 12/9 missing
    { date: '2026-12-04', lines: lines(0, 0) }, // a weekend between: no gap
  ]

  it('leaves out the day on screen and lists the others newest first, with each line’s share', () => {
    const rows = historyRows(records, { current: '2026-12-11', periods: PERIODS, year: '2026' })
    const days = rows.filter((r) => r.kind === 'day')
    expect(days.map((r) => r.label)).toEqual(['12/10', '12/7', '12/4'])
    expect(days[0]!.shares[0]).toBeCloseTo(0.25, 10)
    expect(days[1]!.shares[0]).toBe(0.5)
    expect(days[2]!.shares[0]).toBeNull()
  })

  it('marks the trading days without a record as a gap, and not a weekend', () => {
    const rows = historyRows(records, { current: '2026-12-11', periods: PERIODS, year: '2026' })
    expect(rows.map((r) => (r.kind === 'day' ? r.label : `gap ${r.label}`))).toEqual([
      '12/10',
      'gap 12/8–12/9 沒有紀錄（2 個交易日）',
      '12/7',
      '12/4',
    ])
  })

  it('counts a gap between the day on screen and the newest record, skipping holidays', () => {
    const rows = historyRows([{ date: '2026-12-08', lines: lines(1, 1) }], {
      current: '2026-12-11',
      periods: PERIODS,
      year: '2026',
      holidays: new Set(['2026-12-10']),
    })
    expect(rows[0]).toEqual({ kind: 'gap', label: '12/9 沒有紀錄', days: 1 })
  })

  it('caps the day rows and leaves out the gaps past the last one shown', () => {
    const rows = historyRows(records, {
      current: '2026-12-11',
      periods: PERIODS,
      year: '2026',
      limit: 1,
    })
    expect(rows.map((r) => r.kind)).toEqual(['day'])
    expect(historyDays(records, '2026-12-11')).toBe(3)
  })

  it('reads a share as missing when a record lacks that line', () => {
    const rows = historyRows([{ date: '2026-12-10', lines: lines(1, 1).slice(0, 1) }], {
      current: '2026-12-11',
      periods: PERIODS,
      year: '2026',
    })
    expect(rows[0]).toMatchObject({ kind: 'day', shares: [0.5, null, null] })
  })
})
