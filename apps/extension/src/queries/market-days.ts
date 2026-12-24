import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import type { DateState, ListingVenue } from '@tickside/core/domain/market-day'
import { previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import {
  fillMarketDays,
  latestMarketDay,
  marketDaysStart,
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
 * The key of what is made of an exchange's saved days. All of it is worked out again when days
 * have come in, whoever asked for them and whether or not it is on screen just then: a page left
 * halfway through a download that another one finished must not come back to the half.
 */
export const madeOfMarketDays = <T extends readonly unknown[]>(venue: ListingVenue, ...what: T) =>
  ['market-days-made', venue, ...what] as const

/** Trading days and the holidays they skip, for `latest`: the last day whose closes are due. */
function useTradingCalendar() {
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
  return { holidays, ready, latest }
}

/** How many of the `count` trading days up to `latest` are not in `settled`. */
export function missingDays(
  settled: ReadonlyMap<string, DateState>,
  {
    count,
    latest,
    from,
    holidays,
  }: { count: number; latest: string; from: string; holidays?: HolidayCalendar },
): number {
  let [days, missing, date] = [0, 0, latest]
  for (; days < count && date >= from; date = previousTaiwanTradingDate(date, holidays)) {
    const state = settled.get(date)
    if (state === 'closed') continue
    days += 1
    if (!state) missing += 1
  }
  return missing
}

/**
 * Tells how many of an exchange's latest `count` trading days would have to be downloaded, asking
 * nobody: for saying how long it takes before it starts. `undefined` until the disk is read.
 */
export function useMissingMarketDays(venue: ListingVenue) {
  const { holidays, ready, latest } = useTradingCalendar()
  const settled = useQuery({
    queryKey: madeOfMarketDays(venue, 'dates'),
    queryFn: () => marketDaysDb.dates(venue),
    // Read again on every visit: another page fills the same days.
    staleTime: 0,
    gcTime: 0,
    networkMode: 'always',
    structuralSharing: false,
  })
  return computed(() => (count: number) => {
    const saved = settled.data.value
    // Nothing saved: whatever the holidays, all of them. That is the first visit, when the
    // schedule itself is still to come.
    if (settled.isError.value || saved?.size === 0) return count
    if (!saved || !ready.value) return undefined
    return missingDays(saved, {
      count,
      latest: latest.value,
      from: marketDaysStart(venue),
      holidays: holidays.value,
    })
  })
}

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
  const { holidays, ready, latest } = useTradingCalendar()

  const client = useQueryClient()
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
      ).finally(() => {
        void client.invalidateQueries({ queryKey: madeOfMarketDays(of) })
      })
    },
    enabled: computed(() => ready.value && toValue(enabled)),
    staleTime: Infinity,
    refetchInterval: (query) => {
      if (query.state.status === 'error') return FAILED_RETRY_MS
      return query.state.data?.awaiting ? AWAITING_RETRY_MS : false
    },
  })
  return { fill, progress, holidays, ready, latest }
}
