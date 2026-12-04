import { describe, expect, it } from 'vitest'

import { exRightsLabel, upcomingEvents, type ExRightsEvent } from './fundamentals'

const event = (date: string, extra: Partial<ExRightsEvent> = {}): ExRightsEvent => ({
  date,
  cashDividend: null,
  stockDividend: null,
  subscription: null,
  ...extra,
})

describe('upcomingEvents', () => {
  it('keeps today and later, soonest first', () => {
    const events = [event('2026-12-30'), event('2026-12-01'), event('2026-12-04')]
    expect(upcomingEvents(events, '2026-12-04').map((e) => e.date)).toEqual([
      '2026-12-04',
      '2026-12-30',
    ])
  })
})

describe('exRightsLabel', () => {
  it('distinguishes dividends, rights and both', () => {
    expect(exRightsLabel(event('d', { cashDividend: 1 }))).toBe('除息')
    expect(exRightsLabel(event('d', { stockDividend: 0.02 }))).toBe('除權')
    expect(exRightsLabel(event('d', { subscription: { ratio: 0.1, price: 10 } }))).toBe('除權')
    expect(exRightsLabel(event('d', { cashDividend: 1, stockDividend: 0.02 }))).toBe('除權息')
    // Announced without amounts yet: the exchanges list it as an ex-dividend date.
    expect(exRightsLabel(event('d'))).toBe('除息')
  })
})
