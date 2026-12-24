import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import type { ListingVenue } from '@tickside/core/domain/market-day'
import {
  fillMarketDays,
  latestMarketDay,
  type FillProgress,
} from '@tickside/core/services/market-days'
import { takeTurn } from '@/platform/exclusive'
import { marketDaysDb } from '@/platform/market-days-db'

import { taiwanHolidaysQuery } from './calendars'

/** While days come in, how often what is made of them is worked out again. */
export const FILLING_REFRESH_MS = 3_000
/** The latest day is due but not out: ask again. */
const AWAITING_RETRY_MS = 10 * 60_000
/** A failed request (offline, the exchange busy): go on from there. */
const FAILED_RETRY_MS = 2 * 60_000

/**
 * Keeps one exchange's latest `count` trading days on this device (ADR 0025) while something
 * shows what is made of them. A first visit fills in over minutes, newest day first; leaving stops
 * it, and coming back goes on from there. The popup and the side panel take turns, and the one
 * waiting shows what the other saves.
 */
export function useMarketDaysFill(
  venue: MaybeRefOrGetter<ListingVenue>,
  count: MaybeRefOrGetter<number>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const year = computed(() => Number(taipeiDate(now.value).slice(0, 4)))
  const thisYear = useQuery(computed(() => taiwanHolidaysQuery(year.value)))
  const lastYear = useQuery(computed(() => taiwanHolidaysQuery(year.value - 1)))
  const holidays = computed<HolidayCalendar>(
    () => new Set([...(lastYear.data.value ?? []), ...(thisYear.data.value ?? [])]),
  )
  // Without a schedule every weekday is asked for; that costs a request per holiday, once.
  // Offline the schedule is paused, not coming: the saved days must show all the same.
  const ready = computed(() => !thisYear.isLoading.value && !lastYear.isLoading.value)
  const latest = computed(() => latestMarketDay(now.value, holidays.value))

  const progress = shallowRef<FillProgress | null>(null)
  const fill = useQuery({
    // `latest` moves on when a new day's closes are due: a page left open then asks for them.
    queryKey: computed(
      () => ['market-days-fill', toValue(venue), toValue(count), latest.value] as const,
    ),
    queryFn: ({ queryKey: [, of, days], signal }) => {
      progress.value = null
      return takeTurn(`market-days:${of}`, { signal, onHandover: () => {} }, () =>
        fillMarketDays({
          venue: of,
          count: days,
          store: marketDaysDb,
          holidays: holidays.value,
          signal,
          onProgress: (next) => {
            if (!signal.aborted) progress.value = next
          },
        }),
      )
    },
    enabled: computed(() => ready.value && toValue(enabled)),
    staleTime: Infinity,
    refetchInterval: (query) => {
      if (query.state.status === 'error') return FAILED_RETRY_MS
      return query.state.data?.awaiting ? AWAITING_RETRY_MS : false
    },
  })
  return { fill, progress, holidays, ready }
}
