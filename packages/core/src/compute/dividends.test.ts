import { describe, expect, it } from 'vitest'

import type { DividendPayout } from '../domain/fundamentals'
import { fillProgress } from './dividends'

const payout = (
  cash: number | null,
  previousClose: number | null,
  extra: Partial<DividendPayout> = {},
): DividendPayout => ({
  fiscalYear: '2026',
  period: 'Q2',
  upcoming: false,
  cash:
    cash === null
      ? null
      : {
          amount: cash,
          exDate: '2026-12-10',
          payDate: null,
          recoveryDays: null,
          recoveryExpired: false,
        },
  stock: null,
  previousClose,
  cashYield: null,
  ...extra,
})

describe('fillProgress', () => {
  it('measures the way back from the ex-dividend reference to the close before', () => {
    // 2330, 2026-12-10: closed 2,120 before a 7-dollar dividend, reference 2,113.
    expect(fillProgress(payout(7, 2120), 2113)).toBe(0)
    expect(fillProgress(payout(7, 2120), 2115)).toBeCloseTo(2 / 7)
    expect(fillProgress(payout(7, 2120), 2120)).toBe(1)
    expect(fillProgress(payout(7, 2120), 2127)).toBe(2)
  })

  it('goes below zero when the price falls under the reference (貼息)', () => {
    // 13 under the 2,113 reference is 13/7 of the dividend.
    expect(fillProgress(payout(7, 2120), 2100)).toBeCloseTo(-13 / 7)
  })

  it('is unknown before the ex date, and with a stock dividend (another reference price)', () => {
    expect(fillProgress(payout(9, 2120, { upcoming: true }), 2120)).toBeNull()
    const withStock = payout(4.25, 87.3, {
      stock: { amount: 0.25, exDate: '2025-09-25', payDate: null },
    })
    expect(fillProgress(withStock, 87.3)).toBeNull()
  })

  it('is unknown without a cash dividend, the close before or a price', () => {
    expect(fillProgress(payout(null, 2120), 2115)).toBeNull()
    expect(fillProgress(payout(7, null), 2115)).toBeNull()
    expect(fillProgress(payout(7, 2120), null)).toBeNull()
  })
})
