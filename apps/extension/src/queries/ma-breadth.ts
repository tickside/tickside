import { useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed } from 'vue'

import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import { fetchMaBreadth } from '@tickside/core/services/market-overview'
import { loadMaBreadthHistory, recordMaBreadth } from '@/platform/user-data/ma-breadth-storage'

import { taiwanHolidaysQuery } from './calendars'

export { MA_BREADTH_PERIODS, type MaBreadth } from '@tickside/core/services/market-overview'

/**
 * The counts compare the previous trading day's close, so they hold all day; this only bounds how
 * long a page that stays open shows an answer before asking again.
 */
const MA_BREADTH_STALE_MS = 30 * 60_000

export const maBreadthKeys = {
  /**
   * Persisted (queries/persistence.ts): bump the version when `MaBreadth` changes shape. The
   * Taipei date makes a page left open past midnight ask again: the counts' `date` moves on then.
   */
  day: (today: string) => ['ma-breadth', 1, today] as const,
  history: ['ma-breadth-history'] as const,
}

/**
 * Last year's TWSE schedule and this year's (each query also holds the year after it). Last year's
 * is best effort: it only matters for the first days of January and for gaps in older history.
 * `undefined` when this year's cannot be had: core then leaves the date unconfirmed.
 */
async function loadHolidays(client: QueryClient, year: number): Promise<Set<string> | undefined> {
  const [current, previous] = await Promise.allSettled([
    client.fetchQuery(taiwanHolidaysQuery(year)),
    client.fetchQuery(taiwanHolidaysQuery(year - 1)),
  ])
  if (current.status === 'rejected') return undefined
  return new Set([...(previous.status === 'fulfilled' ? previous.value : []), ...current.value])
}

/**
 * 站上均線家數: six small screener requests while 漲跌家數 is on screen, once a day (no polling).
 * The holidays come first: `date` is the trading day before the result time, which a long weekend
 * moves. An answer core calls `dateConfirmed` is recorded as that day's snapshot
 * (`ma-breadth-storage.ts`, first write wins) and the history re-read; any other is shown with its
 * date marked as inferred, and not kept: a wrong date would be stored for good.
 */
export function useMaBreadth() {
  const client = useQueryClient()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const today = computed(() => taipeiDate(now.value))
  return useQuery({
    queryKey: computed(() => maBreadthKeys.day(today.value)),
    queryFn: async ({ queryKey: [, , day], signal }) => {
      const holidays = await loadHolidays(client, Number(day.slice(0, 4)))
      const breadth = await fetchMaBreadth({ signal, holidays })
      if (breadth.dateConfirmed && (await recordMaBreadth(breadth))) {
        void client.invalidateQueries({ queryKey: maBreadthKeys.history })
      }
      return breadth
    },
    staleTime: MA_BREADTH_STALE_MS,
  })
}

/**
 * The holidays the history's gap rows count trading days with: last year's and this year's, so a
 * gap across New Year (and last year's closures) is not counted as missed trading days.
 */
export function useHistoryHolidays() {
  const year = Number(taipeiDate(new Date()).slice(0, 4))
  const current = useQuery(taiwanHolidaysQuery(year))
  const previous = useQuery(taiwanHolidaysQuery(year - 1))
  return computed<HolidayCalendar>(
    () => new Set([...(previous.data.value ?? []), ...(current.data.value ?? [])]),
  )
}

/** The recorded days, newest first, read from storage once per page and again after a record. */
export function useMaBreadthHistory() {
  return useQuery({
    queryKey: maBreadthKeys.history,
    queryFn: loadMaBreadthHistory,
    staleTime: Infinity,
  })
}
