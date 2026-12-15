import { describe, expect, it } from 'vitest'

import {
  customFrom,
  isDate,
  parsePeriod,
  periodLabel,
  periodProblem,
  periodRange,
  upcomingRange,
  storePeriod,
  type RealizedPeriod,
} from './realized-period'

const today = '2026-12-15'

describe('the 已實現 period as stored', () => {
  it('round-trips every kind', () => {
    const periods: RealizedPeriod[] = [
      { kind: 'year', year: '2024' },
      { kind: 'all' },
      { kind: 'custom', from: '2025-03-01', to: '2026-06-30' },
    ]
    for (const period of periods) {
      expect(parsePeriod(storePeriod(period, today), today)).toEqual(period)
    }
  })

  it('keeps this year as "this year", so it moves on when the year does', () => {
    const stored = storePeriod({ kind: 'year', year: '2026' }, today)
    expect(stored).toBeNull()
    expect(parsePeriod(stored, '2027-01-04')).toEqual({ kind: 'year', year: '2027' })
    // A past year chosen stays that year.
    expect(parsePeriod(storePeriod({ kind: 'year', year: '2025' }, today), '2027-01-04')).toEqual({
      kind: 'year',
      year: '2025',
    })
  })

  it('falls back to this year on anything it cannot read', () => {
    for (const stored of ['', 'y:26', 'c:2026-01-01', 'c:2026-02-30:2026-03-01', 'week']) {
      expect(parsePeriod(stored, today)).toEqual({ kind: 'year', year: '2026' })
    }
  })
})

describe('periodRange, periodProblem', () => {
  it('takes a past year whole, and anything else up to today at most', () => {
    expect(periodRange({ kind: 'year', year: '2025' }, today)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    })
    // This year, everything and a range past today stop at today: what is paid later is not
    // realized yet.
    expect(periodRange({ kind: 'year', year: '2026' }, today)).toEqual({
      from: '2026-01-01',
      to: today,
    })
    expect(periodRange({ kind: 'all' }, today)).toEqual({ from: undefined, to: today })
    expect(periodRange({ kind: 'custom', from: '2026-06-01', to: '2027-01-31' }, today)).toEqual({
      from: '2026-06-01',
      to: today,
    })
  })

  it('leaves what comes after today to the 待發放 line', () => {
    expect(upcomingRange({ kind: 'year', year: '2026' }, today)).toEqual({
      from: '2026-12-16',
      to: '2026-12-31',
    })
    expect(upcomingRange({ kind: 'all' }, '2026-12-31')).toEqual({
      from: '2027-01-01',
      to: undefined,
    })
    expect(upcomingRange({ kind: 'year', year: '2025' }, today)).toBeNull()
    expect(upcomingRange({ kind: 'custom', from: '2026-03-01', to: today }, today)).toBeNull()
  })

  it('refuses a range that ends before it starts', () => {
    expect(periodProblem({ kind: 'custom', from: '2026-06-01', to: '2026-05-31' })).not.toBeNull()
    expect(periodProblem({ kind: 'custom', from: '2026-06-01', to: '2026-06-01' })).toBeNull()
  })

  it('checks a date is a real calendar day', () => {
    expect(isDate('2024-02-29')).toBe(true)
    expect(isDate('2026-02-29')).toBe(false)
    expect(isDate('2026-1-05')).toBe(false)
  })
})

describe('customFrom: a switch to 自訂 starts from the period on screen', () => {
  it('takes this year up to today, a past year whole, everything from the first trade', () => {
    expect(customFrom({ kind: 'year', year: '2026' }, today, '2020-03-02')).toEqual({
      kind: 'custom',
      from: '2026-01-01',
      to: today,
    })
    expect(customFrom({ kind: 'year', year: '2024' }, today, '2020-03-02')).toEqual({
      kind: 'custom',
      from: '2024-01-01',
      to: '2024-12-31',
    })
    expect(customFrom({ kind: 'all' }, today, '2020-03-02')).toEqual({
      kind: 'custom',
      from: '2020-03-02',
      to: today,
    })
  })
})

describe('periodLabel', () => {
  it('writes the year once', () => {
    expect(periodLabel({ kind: 'year', year: '2025' }, today)).toBe('2025 年')
    expect(periodLabel({ kind: 'custom', from: '2026-03-01', to: '2026-06-30' }, today)).toBe(
      '3/1–6/30',
    )
    expect(periodLabel({ kind: 'custom', from: '2025-03-01', to: '2025-06-30' }, today)).toBe(
      '2025/3/1–6/30',
    )
    // Across years on both ends, this year's too: "2025/3/1–6/30" would read as one year.
    expect(periodLabel({ kind: 'custom', from: '2025-03-01', to: '2026-06-30' }, today)).toBe(
      '2025/3/1–2026/6/30',
    )
  })
})
