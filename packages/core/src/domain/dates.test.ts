import { expect, it } from 'vitest'

import { daysBetween, isWeekend, mondayOf, shiftDate, weekdayOf } from './dates'

it('goes over months, years and a leap day either way', () => {
  expect(shiftDate('2026-12-30', 3)).toBe('2027-01-02')
  expect(shiftDate('2028-03-01', -1)).toBe('2028-02-29')
  expect(shiftDate('2026-12-30', 0)).toBe('2026-12-30')
  expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
  expect(daysBetween('2027-01-02', '2026-12-30')).toBe(-3)
})

it('has weeks from Monday to Sunday', () => {
  // 2026-12-28 is a Monday.
  const week = Array.from({ length: 7 }, (_, i) => shiftDate('2026-12-28', i))
  expect(week.map(weekdayOf)).toEqual([1, 2, 3, 4, 5, 6, 0])
  expect(new Set(week.map(mondayOf))).toEqual(new Set(['2026-12-28']))
  expect(week.filter(isWeekend)).toEqual(['2027-01-02', '2027-01-03'])
})
