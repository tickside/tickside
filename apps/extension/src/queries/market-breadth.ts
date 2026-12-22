import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { marketBreadth, type BreadthDay } from '@tickside/core/compute/market-breadth'
import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import type { ListingVenue } from '@tickside/core/domain/market-day'
import {
  fillMarketDays,
  latestMarketDay,
  loadMarketDays,
  marketDaysStart,
  type FillProgress,
} from '@tickside/core/services/market-days'
import { takeTurn } from '@/platform/exclusive'
import { marketDaysDb } from '@/platform/market-days-db'

import { taiwanHolidaysQuery } from './calendars'

export type { BreadthDay, FillProgress, ListingVenue }
export { marketDaysStart }

/** The averages counted: 週線、月線、季線. */
export const BREADTH_PERIODS = [5, 20, 60] as const

/** Trading days a first visit fetches, and each 載入更早 adds: about 2.5 minutes. */
export const BREADTH_PAGE = 60

/** While days come in, how often the figures are computed again from what is saved. */
const FILLING_REFRESH_MS = 3_000
/** The latest day is due but not out: ask again. */
const AWAITING_RETRY_MS = 10 * 60_000
/** A failed request (offline, the exchange busy): go on from there. */
const FAILED_RETRY_MS = 2 * 60_000

export const marketBreadthKeys = {
  /** `latest` moves on when a new day's closes are due: a page left open then asks for them. */
  fill: (venue: ListingVenue, count: number, latest: string) =>
    ['market-days-fill', venue, count, latest] as const,
  days: (venue: ListingVenue, count: number) => ['market-breadth', venue, count] as const,
}

/**
 * One exchange's breadth over its latest `count` trading days (core `marketBreadth`), oldest
 * first. The closes it needs are fetched only while something shows it, and kept (ADR 0025): a
 * first visit fills in over minutes, newest day first, so `days` grows meanwhile; leaving stops
 * the filling, and coming back goes on from there. The popup and the side panel take turns, and
 * the one waiting shows what the other saves.
 */
export function useMarketBreadth(
  venue: MaybeRefOrGetter<ListingVenue>,
  count: MaybeRefOrGetter<number>,
) {
  const client = useQueryClient()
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
    queryKey: computed(() => marketBreadthKeys.fill(toValue(venue), toValue(count), latest.value)),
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
    enabled: ready,
    staleTime: Infinity,
    refetchInterval: (query) => {
      if (query.state.status === 'error') return FAILED_RETRY_MS
      return query.state.data?.awaiting ? AWAITING_RETRY_MS : false
    },
  })

  const breadth = useQuery({
    queryKey: computed(() => marketBreadthKeys.days(toValue(venue), toValue(count))),
    queryFn: async ({ queryKey: [, of, days] }): Promise<BreadthDay[]> => {
      const loaded = await loadMarketDays({
        venue: of,
        count: days,
        store: marketDaysDb,
        holidays: holidays.value,
      })
      return marketBreadth(loaded.days, loaded.adjustments, BREADTH_PERIODS)
    },
    enabled: ready,
    staleTime: Infinity,
    // Reads this device only.
    networkMode: 'always',
    // Another exchange's days must not stand in for this one's.
    placeholderData: (previous, query) =>
      query?.queryKey[1] === toValue(venue) ? keepPreviousData(previous) : undefined,
    refetchInterval: computed(() => (fill.isFetching.value ? FILLING_REFRESH_MS : false)),
  })
  // Also when the holidays arrive late: they decide which dates are gaps.
  watch([fill.isFetching, holidays], ([fetching]) => {
    if (!fetching) {
      void client.invalidateQueries({ queryKey: ['market-breadth', toValue(venue)] })
    }
  })

  return {
    /** Oldest first; empty until the first day is in. */
    days: computed(() => breadth.data.value ?? []),
    /** Nothing read from the database yet. */
    pending: breadth.isPending,
    filling: fill.isFetching,
    /** `null` while waiting for another page to finish its turn. */
    progress: computed(() => (fill.isFetching.value ? progress.value : null)),
    /** The day due but not published yet. */
    awaiting: computed(() => fill.data.value?.awaiting ?? null),
    /** There is nothing older to load. */
    atStart: computed(() => fill.data.value?.atStart ?? false),
    /** What stopped the filling, or kept the saved days from being read; `null` while retrying. */
    error: computed(() => (fill.isFetching.value ? null : fill.error.value) ?? breadth.error.value),
    retry: () => {
      void fill.refetch()
      void breadth.refetch()
    },
  }
}
