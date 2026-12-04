import { describe, expect, it } from 'vitest'

import { nyseHolidays } from './us-holidays'

describe('nyseHolidays', () => {
  it('matches the published 2026 NYSE calendar', () => {
    expect([...nyseHolidays(2026)].toSorted()).toEqual([
      '2026-01-01',
      '2026-01-19',
      '2026-02-16',
      '2026-04-03', // Good Friday (Easter 2026-04-05)
      '2026-05-25',
      '2026-06-19',
      '2026-07-03', // July 4 is a Saturday
      '2026-09-07',
      '2026-11-26',
      '2026-12-25',
    ])
  })

  it('matches the published 2027 NYSE calendar', () => {
    expect([...nyseHolidays(2027)].toSorted()).toEqual([
      '2027-01-01',
      '2027-01-18',
      '2027-02-15',
      '2027-03-26', // Good Friday (Easter 2027-03-28)
      '2027-05-31',
      '2027-06-18', // June 19 is a Saturday
      '2027-07-05', // July 4 is a Sunday
      '2027-09-06',
      '2027-11-25',
      '2027-12-24', // December 25 is a Saturday
    ])
  })

  it('does not observe New Year on the preceding Friday when Jan 1 is a Saturday', () => {
    const y2022 = nyseHolidays(2022) // 2022-01-01 was a Saturday
    expect(y2022.has('2021-12-31')).toBe(false)
    expect([...y2022].some((d) => d.startsWith('2022-01-0'))).toBe(false)
  })
})
