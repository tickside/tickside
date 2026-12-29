import { useQuery } from '@tanstack/vue-query'
import { computed, type ComputedRef } from 'vue'

import type { Venue } from '@tickside/core/domain/instrument'
import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import { fetchTaiwanHolidays, usHolidayCalendar } from '@tickside/core/services/calendars'

export type MarketCalendars = Readonly<Record<Venue, HolidayCalendar>>

const DAY = 24 * 60 * 60_000

/**
 * The TWSE holiday schedule for `year` and the next, as query options: shared by
 * `useMarketCalendars` and a `queryFn` that must not run without it (`client.fetchQuery`).
 */
export const taiwanHolidaysQuery = (
  year: number,
  /** `background` for one that nothing waits for. */
  under: (signal: AbortSignal) => AbortSignal = (signal) => signal,
) => ({
  queryKey: ['calendars', 'twse', year] as const,
  queryFn: ({ signal }: { signal: AbortSignal }) => fetchTaiwanHolidays(year, under(signal)),
  staleTime: 7 * DAY,
})

/**
 * Holiday calendars per venue. Taiwan (stocks and TAIFEX futures share the TWSE schedule) comes
 * from TWSE for this and next year, cached for days; US closures are computed locally.
 * Until the TWSE schedule loads, Taiwan weekdays count as trading days.
 */
export function useMarketCalendars(): ComputedRef<MarketCalendars> {
  const year = Number(taipeiDate(new Date()).slice(0, 4))
  const tw = useQuery(taiwanHolidaysQuery(year))
  const us = usHolidayCalendar(year)

  return computed(() => {
    const twHolidays: HolidayCalendar = new Set(tw.data.value ?? [])
    return { tse: twHolidays, otc: twHolidays, fut: twHolidays, us }
  })
}
