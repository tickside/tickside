import { expect, it } from 'vitest'

import type { DateState } from '@tickside/core/domain/market-day'

import { missingDays } from './market-days'

const settled = (days: Record<string, DateState>) => new Map(Object.entries(days))
// 2026-12-21 is a Monday.
const week = { count: 5, latest: '2026-12-23', from: '2011-01-01' }

it('counts the trading days that are not saved, skipping weekends and holidays', () => {
  const saved = settled({ '2026-12-23': 'final', '2026-12-21': 'early', '2026-12-16': 'final' })
  // 12/22, 12/18 and 12/17 are left; without a session on the 22nd, 12/16 is one of the five.
  expect(missingDays(saved, week)).toBe(3)
  expect(missingDays(saved, { ...week, holidays: new Set(['2026-12-22']) })).toBe(2)
  expect(missingDays(new Map(), week)).toBe(5)
})

it('looks past a day known to have had no session', () => {
  const saved = settled({
    '2026-12-23': 'final',
    '2026-12-22': 'closed',
    '2026-12-21': 'final',
    '2026-12-18': 'final',
    '2026-12-17': 'final',
    '2026-12-16': 'final',
  })
  expect(missingDays(saved, week)).toBe(0)
})

it('does not count days before the first the exchange has', () => {
  expect(missingDays(new Map(), { ...week, from: '2026-12-22' })).toBe(2)
})
