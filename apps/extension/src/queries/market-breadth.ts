import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { marketBreadth, type BreadthDay } from '@tickside/core/compute/market-breadth'
import type { ListingVenue } from '@tickside/core/domain/market-day'
import {
  loadMarketDays,
  marketDaysStart,
  type FillProgress,
} from '@tickside/core/services/market-days'
import { marketDaysDb } from '@/platform/market-days-db'

import { FILLING_REFRESH_MS, madeOfMarketDays, useMarketDaysFill } from './market-days'
import { seedProgress } from './market-seed'

export type { BreadthDay, FillProgress, ListingVenue }
export { marketDaysStart }

/** The averages counted: 週線、月線、季線. */
export const BREADTH_PERIODS = [5, 20, 60] as const

/** Trading days a first visit shows, and each 載入更早 adds. */
export const BREADTH_PAGE = 60

/**
 * One exchange's breadth over its latest `count` trading days (core `marketBreadth`), oldest
 * first. The closes it needs come in while something shows it (`market-days.ts`), so `days` grows
 * meanwhile.
 */
export function useMarketBreadth(
  venue: MaybeRefOrGetter<ListingVenue>,
  count: MaybeRefOrGetter<number>,
) {
  const client = useQueryClient()
  const { fill, progress, holidays, ready } = useMarketDaysFill(venue, count)

  const breadth = useQuery({
    queryKey: computed(() => madeOfMarketDays(toValue(venue), 'breadth', toValue(count))),
    queryFn: async ({ queryKey: [, of, , days] }): Promise<BreadthDay[]> => {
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
  // The holidays may arrive late, and decide which dates are gaps.
  watch(holidays, () => {
    void client.invalidateQueries({ queryKey: madeOfMarketDays(toValue(venue), 'breadth') })
  })

  return {
    /** Oldest first; empty until the first day is in. */
    days: computed(() => breadth.data.value ?? []),
    /** Nothing read from the database yet. */
    pending: breadth.isPending,
    filling: fill.isFetching,
    /** `null` while waiting for another page to finish its turn. */
    progress: computed(() => (fill.isFetching.value ? progress.value : null)),
    /** The first download of the whole market, stocks at a time: days are only counted after it. */
    seeding: computed(() => (fill.isFetching.value ? seedProgress.value : null)),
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
