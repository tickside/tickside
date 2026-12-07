import { fetchTwseHolidays } from '../data/sources/twse/holiday-schedule'
import type { HolidayCalendar } from '../domain/market'
import { nyseHolidays } from '../domain/us-holidays'

/**
 * Taiwan closures (stocks and TAIFEX futures share the TWSE schedule) for `year` and the next
 * one, as market-zone dates. Next year's schedule is often unpublished until late in the year,
 * so only this year's failing is an error.
 */
export async function fetchTaiwanHolidays(year: number, signal?: AbortSignal): Promise<string[]> {
  const [current, next] = await Promise.all([
    fetchTwseHolidays(year, signal),
    fetchTwseHolidays(year + 1, signal).catch(() => []),
  ])
  return [...current, ...next]
}

/** NYSE closures for `year` and the next one, computed locally. */
export function usHolidayCalendar(year: number): HolidayCalendar {
  return new Set([...nyseHolidays(year), ...nyseHolidays(year + 1)])
}
