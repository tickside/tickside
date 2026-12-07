import { describe, expect, it } from 'vitest'

import type { OptionsDaily } from '../domain/options'
import { maxPain, summarizeExpiries } from './options'

describe('maxPain', () => {
  it('finds the strike where holders are paid least', () => {
    // Total payout to holders if settled at each strike: 90 → 2050, 100 → 1450, 110 → 1400,
    // 120 → 1450, 130 → 2050.
    const strikes = [
      { strike: 90, call: 10, put: 0 },
      { strike: 100, call: 50, put: 5 },
      { strike: 110, call: 5, put: 5 },
      { strike: 120, call: 5, put: 50 },
      { strike: 130, call: 0, put: 10 },
    ]
    expect(maxPain(strikes)).toBe(110)
  })

  it('returns null without open interest', () => {
    expect(maxPain([{ strike: 100, call: 0, put: 0 }])).toBeNull()
  })
})

const series = (
  expiry: string,
  expiryDate: string,
  strike: number,
  right: 'call' | 'put',
  openInterest: number,
) => ({ expiry, expiryDate, strike, right, openInterest, volume: 0, settlement: null })

describe('summarizeExpiries', () => {
  const daily: OptionsDaily = {
    date: '2026-12-04',
    series: [
      series('202612F1', '2026-12-04', 40_000, 'call', 999), // expires today: excluded
      series('202612W2', '2026-12-09', 40_000, 'call', 100),
      series('202612W2', '2026-12-09', 40_000, 'put', 50),
      series('202612W2', '2026-12-09', 41_000, 'call', 300),
      series('202612', '2026-12-16', 42_000, 'put', 80),
    ],
  }

  it('leaves out series expiring on the report date and orders by expiry', () => {
    const result = summarizeExpiries(daily)
    expect(result.map((e) => e.expiry)).toEqual(['202612W2', '202612'])
  })

  it('totals open interest, ratio and walls per expiry', () => {
    const [w2] = summarizeExpiries(daily)
    expect(w2).toMatchObject({ callOpenInterest: 400, putOpenInterest: 50, putCallRatio: 0.125 })
    expect(w2?.callWalls).toEqual([
      { strike: 41_000, openInterest: 300 },
      { strike: 40_000, openInterest: 100 },
    ])
  })
})
