/**
 * NYSE full-day closures, computed from the exchange's published rules (no free official feed).
 * Early closes (13:00 on the day after Thanksgiving, Christmas Eve, July 3) are not modelled:
 * polling simply runs a little longer on those days.
 *
 * Rules: New Year's Day (Sunday → Monday; Saturday → not observed), MLK Day (3rd Mon Jan),
 * Washington's Birthday (3rd Mon Feb), Good Friday, Memorial Day (last Mon May), Juneteenth,
 * Independence Day, Labor Day (1st Mon Sep), Thanksgiving (4th Thu Nov), Christmas.
 * Fixed-date holidays on a Saturday move to Friday and on a Sunday to Monday.
 */
const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)

/** nth (1-based) weekday of a month; n = -1 for the last one. Weekday: 0 = Sunday. */
function nthWeekday(year: number, month: number, weekday: number, n: number): string {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
    return iso(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7)
  }
  const lastDay = new Date(Date.UTC(year, month, 0))
  return iso(year, month, lastDay.getUTCDate() - ((lastDay.getUTCDay() - weekday + 7) % 7))
}

function observed(year: number, month: number, day: number): string {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  if (weekday === 6) return iso(year, month, day - 1)
  if (weekday === 0) return iso(year, month, day + 1)
  return iso(year, month, day)
}

/** Gregorian Easter Sunday (anonymous Gregorian algorithm). */
function easter(year: number): { month: number; day: number } {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  return { month, day: ((h + l - 7 * m + 114) % 31) + 1 }
}

export function nyseHolidays(year: number): Set<string> {
  const goodFriday = easter(year)
  const newYear = new Date(Date.UTC(year, 0, 1)).getUTCDay()
  return new Set(
    [
      newYear === 6 ? null : observed(year, 1, 1),
      nthWeekday(year, 1, 1, 3),
      nthWeekday(year, 2, 1, 3),
      iso(year, goodFriday.month, goodFriday.day - 2),
      nthWeekday(year, 5, 1, -1),
      observed(year, 6, 19),
      observed(year, 7, 4),
      nthWeekday(year, 9, 1, 1),
      nthWeekday(year, 11, 4, 4),
      observed(year, 12, 25),
    ].filter((date) => date !== null),
  )
}
