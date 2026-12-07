import { useQuery } from '@tanstack/vue-query'
import { computed, type ComputedRef } from 'vue'

import { fetchTwseHolidays } from '@tickside/core/data/sources/twse/holiday-schedule'
import type { Venue } from '@tickside/core/domain/instrument'
import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import { nyseHolidays } from '@tickside/core/domain/us-holidays'

export type MarketCalendars = Readonly<Record<Venue, HolidayCalendar>>

const DAY = 24 * 60 * 60_000

/**
 * Holiday calendars per venue. Taiwan (stocks and TAIFEX futures share the TWSE schedule) comes
 * from TWSE for this and next year, cached for days; US closures are computed locally.
 * Until the TWSE schedule loads, Taiwan weekdays count as trading days.
 */
export function useMarketCalendars(): ComputedRef<MarketCalendars> {
  const year = Number(taipeiDate(new Date()).slice(0, 4))
  const tw = useQuery({
    queryKey: ['calendars', 'twse', year] as const,
    queryFn: async ({ signal }) => {
      const [current, next] = await Promise.all([
        fetchTwseHolidays(year, signal),
        fetchTwseHolidays(year + 1, signal).catch(() => []),
      ])
      return [...current, ...next]
    },
    staleTime: 7 * DAY,
  })
  const us = new Set([...nyseHolidays(year), ...nyseHolidays(year + 1)])

  return computed(() => {
    const twHolidays: HolidayCalendar = new Set(tw.data.value ?? [])
    return { tse: twHolidays, otc: twHolidays, fut: twHolidays, us }
  })
}
