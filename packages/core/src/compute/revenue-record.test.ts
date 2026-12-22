import { describe, expect, it } from 'vitest'

import type { MonthlyRevenue } from '../domain/fundamentals'
import { revenueRecord } from './revenue-record'

/** Newest first, counting back from 2026-11. */
const months = (revenues: readonly number[]) =>
  revenues.map((revenue, n): MonthlyRevenue => ({
    month: new Date(Date.UTC(2026, 10 - n, 1)).toISOString().slice(0, 7),
    revenue,
    ytd: null,
    mom: null,
    yoy: 0.2,
    ytdYoy: null,
  }))
const past = Array.from({ length: 59 }, (_, n) => 100 + (n % 12))

describe('revenueRecord', () => {
  it('finds a latest month above every other', () => {
    expect(revenueRecord(months([112, ...past]))).toEqual({
      month: '2026-11',
      revenue: 112,
      yoy: 0.2,
      months: 60,
    })
  })

  it('is silent when an earlier month was as high, however long ago', () => {
    expect(revenueRecord(months([111, ...past]))).toBeNull()
    expect(revenueRecord(months([112, ...past.slice(0, -1), 500]))).toBeNull()
    // Last month's record is not this month's.
    expect(revenueRecord(months([112, 113, ...past]))).toBeNull()
  })

  it('claims nothing from a short history or a month without revenue', () => {
    expect(revenueRecord(months([500, ...past.slice(0, 34)]))).toBeNull()
    expect(revenueRecord(months([500, ...past.slice(0, 35)]))).not.toBeNull()
    expect(revenueRecord(months([-1, ...past.map(() => -5)]))).toBeNull()
    expect(revenueRecord([])).toBeNull()
  })
})
