import { z } from 'zod/mini'

import { requestJson } from '../../http/request'
import { SourceError } from '../../http/errors'
import { TWSE_SOURCE, twseLimiter } from './client'

// docs/research/data-sources.md §4.2
const scheduleSchema = z.object({
  stat: z.string(),
  data: z.optional(z.array(z.array(z.string()))),
})

export type HolidayScheduleResponse = z.infer<typeof scheduleSchema>
export { scheduleSchema as holidayScheduleSchema }

/**
 * Dates without trading. The schedule also lists the first/last trading days around long
 * holidays ("開始交易日", "最後交易日"); those are trading days and are excluded.
 */
export function normalizeHolidaySchedule(response: HolidayScheduleResponse): string[] {
  return (response.data ?? []).flatMap(([date, name]) => {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !name) return []
    return name.includes('交易日') ? [] : [date]
  })
}

/** TWSE market holidays for a calendar year; `[]` for a year not yet published. */
export async function fetchTwseHolidays(year: number, signal?: AbortSignal): Promise<string[]> {
  const url = `https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?date=${year}0101&response=json`
  const response = await requestJson(url, scheduleSchema, {
    source: TWSE_SOURCE,
    signal,
    limiter: twseLimiter,
  })
  // An unpublished year answers `stat: "ok"` with empty `data`.
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', TWSE_SOURCE, `stat ${response.stat}`, { url })
  }
  return normalizeHolidaySchedule(response)
}
