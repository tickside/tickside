import { describe, expect, it } from 'vitest'

import type { StockRows } from '../domain/stock-rows'
import { brokersDay, rowsDue } from './chips-by-stock'

const at = (time: string) => new Date(`${time}:00+08:00`)
const rows = (latest: string, asked: string): StockRows => ({
  date: latest ? [latest] : [],
  value: latest ? [1] : [],
  asked: at(asked).getTime(),
})
const due = (dataset: 'brokers' | 'holders', known: StockRows | undefined, now: string) =>
  rowsDue(dataset, at(now), brokersDay(at(now)))(known)

describe('rowsDue of 主力', () => {
  it('has one day for all stocks: the one before, until it is out for every one', () => {
    expect(brokersDay(at('2026-12-30T17:30'))).toBe('2026-12-29')
    expect(brokersDay(at('2026-12-30T18:00'))).toBe('2026-12-30')
    // Over a weekend, and a holiday.
    expect(brokersDay(at('2027-01-03T12:00'), new Set(['2027-01-01']))).toBe('2026-12-31')
  })

  it('asks for a stock once a day, and not for one that has the day already', () => {
    const early = rows('2026-12-30', '2026-12-30T16:30')
    expect(due('brokers', early, '2026-12-30T20:00')).toBe(false)
    expect(due('brokers', early, '2026-12-31T17:59')).toBe(false)
    expect(due('brokers', early, '2026-12-31T18:00')).toBe(true)
    expect(due('brokers', undefined, '2026-12-30T12:00')).toBe(true)
  })

  it('asks at once for a day that came out since, and now and then for one that is late', () => {
    const before = '2026-12-29'
    expect(due('brokers', rows(before, '2026-12-30T17:55'), '2026-12-30T18:01')).toBe(true)
    // Asked after it was due, and without it: it did not trade, or its day is late.
    expect(due('brokers', rows(before, '2026-12-30T18:01'), '2026-12-30T18:20')).toBe(false)
    expect(due('brokers', rows(before, '2026-12-30T18:01'), '2026-12-30T18:31')).toBe(true)
    expect(due('brokers', rows('', '2026-12-30T18:01'), '2026-12-30T18:20')).toBe(false)
  })

  it('does not ask for a later day than the one judged, as where there were no closes', () => {
    const isDue = rowsDue('brokers', at('2026-12-30T18:05'), '2026-12-29')
    expect(isDue(rows('2026-12-29', '2026-12-29T20:00'))).toBe(false)
    expect(isDue(rows('2026-12-28', '2026-12-29T17:00'))).toBe(true)
  })

  it('asks again for what was saved while the clock was ahead', () => {
    expect(due('brokers', rows('2026-12-30', '2027-05-01T12:00'), '2026-12-30T20:00')).toBe(true)
  })

  it('does not ask again for what came a moment after the clock was read', () => {
    const isDue = rowsDue('brokers', at('2026-12-30T20:00'), '2026-12-30')
    const asked = at('2026-12-30T20:00').getTime() + 900
    expect(isDue({ date: ['2026-12-30'], value: [1], asked })).toBe(false)
    expect(isDue({ date: [], value: [], asked })).toBe(false)
  })
})

describe('rowsDue of the large holders', () => {
  it('asks again only once there can be another week', () => {
    const week = rows('2026-12-24', '2026-12-28T12:00')
    expect(due('holders', week, '2026-12-29T23:00')).toBe(false)
    expect(due('holders', week, '2026-12-30T12:00')).toBe(true)
    // Not out yet: twice a day.
    const asked = rows('2026-12-24', '2026-12-30T12:00')
    expect(due('holders', asked, '2026-12-30T23:00')).toBe(false)
    expect(due('holders', asked, '2026-12-31T00:00')).toBe(true)
  })
})
