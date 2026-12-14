import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import { sessionByChange } from './session-by-change'

/** Daily bars at 09:00 Taipei of each date, closing at each value. */
const bars = (days: [date: string, close: number][]): Candle[] =>
  days.map(([date, close]) => ({
    time: Date.parse(`${date}T09:00:00+08:00`) / 1000,
    open: close,
    high: close,
    low: close,
    close,
    volume: 0,
  }))

// TAIEX, 2026-12-09 to 12-14: +0.64%, -5.31%, +0.58%.
const TAIEX = bars([
  ['2026-12-09', 36690.62],
  ['2026-12-10', 36925.19],
  ['2026-12-11', 34963.39],
  ['2026-12-14', 35166.48],
])

describe('sessionByChange', () => {
  it('finds the session whose close-to-close change the figures carry, to their rounding', () => {
    expect(sessionByChange(TAIEX, 0.0058)).toBe('2026-12-14')
    expect(sessionByChange(TAIEX, -0.0531)).toBe('2026-12-11')
    expect(sessionByChange(TAIEX, 0.0064)).toBe('2026-12-10')
  })

  it('answers no session rather than the nearest one', () => {
    expect(sessionByChange(TAIEX, 0.0062)).toBeNull()
    expect(sessionByChange(TAIEX, 0.0058, { lookback: 0 })).toBeNull()
    expect(sessionByChange([], 0.0058)).toBeNull()
  })

  it('looks back only `lookback` sessions', () => {
    expect(sessionByChange(TAIEX, 0.0064, { lookback: 2 })).toBeNull()
  })

  it('answers no session when two moves match: a live bar may pass through yesterday’s', () => {
    // Yesterday +1.00%; today's bar, still moving, at +1.00% too.
    const twice = bars([
      ['2026-12-10', 100],
      ['2026-12-11', 101],
      ['2026-12-14', 102.01],
    ])
    expect(sessionByChange(twice, 0.01)).toBeNull()
    expect(sessionByChange(twice, 0.01, { lookback: 1 })).toBe('2026-12-14')
  })
})
