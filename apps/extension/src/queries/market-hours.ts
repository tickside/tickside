import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import { venueOf } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import { LISTING_VENUES, type ListingVenue } from '@tickside/core/domain/market-day'
import { fetchMarketHours, sessionsMissing } from '@tickside/core/services/market-hours'
import type { MarketFetchProgress, VenueFailures } from '@tickside/core/services/market-seed'
import { marketHoursDb, type VenueHours } from '@/platform/market-hours-db'

import { useMarketCalendars } from './calendars'
import { usePollWhileOpen } from './poll'

/** While they trade, hourly bars are good for as long as one is in the making. */
const STALE_MS = 30 * 60_000
/** After a failure, and after the close until the day's last bars are in. */
const RETRY_MS = 2 * 60_000
const KEY = ['market-hours'] as const

export interface KeptHours {
  of: Partial<Record<ListingVenue, VenueHours>>
  /** Why an exchange has none, or still those of before. */
  failures: VenueFailures
}

/**
 * `before` with what is saved of each exchange, by this page before or by another, where that is
 * newer and `isUsable`. What cannot be read is fetched instead.
 */
export async function withSavedHours(
  before: KeptHours | undefined,
  isUsable: (at: number) => boolean,
): Promise<KeptHours | undefined> {
  const saved = await Promise.all(
    LISTING_VENUES.map(async (venue): Promise<KeptHours['of']> => {
      try {
        const at = await marketHoursDb.at(venue)
        if (at === null || at <= (before?.of[venue]?.at ?? 0) || !isUsable(at)) return {}
        const hours = await marketHoursDb.load(venue)
        return hours ? { [venue]: hours } : {}
      } catch {
        return {}
      }
    }),
  )
  const newer: KeptHours['of'] = Object.assign({}, ...saved)
  const failures = Object.entries(before?.failures ?? {}).filter(([venue]) => !(venue in newer))
  return Object.keys(newer).length === 0
    ? before
    : { of: { ...before?.of, ...newer }, failures: Object.fromEntries(failures) }
}

/**
 * The hourly bars after `before`: asked for only of the exchanges that failed or whose bars are no
 * longer good. Those that fail keep the bars there were, and it throws only when there are none.
 */
export async function renewHours(
  before: KeptHours | undefined,
  {
    isGood,
    holidays,
    signal,
    onProgress,
  }: {
    /** Whether bars asked for at `at` will do. */
    isGood: (at: number) => boolean
    holidays: HolidayCalendar
    signal: AbortSignal
    onProgress: (progress: MarketFetchProgress) => void
  },
): Promise<KeptHours> {
  const due = LISTING_VENUES.filter((venue) => {
    const kept = before?.of[venue]
    return !kept || before?.failures[venue] !== undefined || !isGood(kept.at)
  })
  if (before && due.length === 0) return before
  const at = Date.now()
  const { bars, failures } = await fetchMarketHours({
    venues: due,
    holidays,
    signal,
    onProgress,
  }).catch((error: unknown) => {
    if (signal.aborted || Object.keys(before?.of ?? {}).length === 0) throw error
    // Some to look at: said to be of before, and asked for again, as when one exchange fails.
    return { bars: new Map(), failures: Object.fromEntries(due.map((venue) => [venue, error])) }
  })
  const of = { ...before?.of }
  for (const venue of due) {
    if (failures[venue] !== undefined) continue
    const own = { at, bars: new Map([...bars].filter(([id]) => venueOf(id) === venue)) }
    of[venue] = own
    // Without room for them they are fetched again the next time, as good as never saved.
    marketHoursDb.save(venue, own).catch((error: unknown) => {
      console.warn('[market-hours] not saved', error)
    })
  }
  return { of, failures }
}

/**
 * The whole market's 60-minute bars (ADR 0030), while they are `wanted` and `ready` to be asked for:
 * those saved at once, and newer ones when the market has traded since.
 */
export function useMarketHours(
  /** Those looked at; both exchanges are fetched whichever they are. */
  venues: MaybeRefOrGetter<readonly ListingVenue[]>,
  {
    wanted,
    ready,
    holidays,
  }: {
    wanted: MaybeRefOrGetter<boolean>
    ready: MaybeRefOrGetter<boolean>
    holidays: MaybeRefOrGetter<HolidayCalendar>
  },
) {
  const client = useQueryClient()
  const fetched = shallowRef<MarketFetchProgress | null>(null)
  const isOpen = usePollWhileOpen(STALE_MS, LISTING_VENUES)
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const missingOf = (at: number) =>
    // From when the computer's clock was ahead: there is no telling.
    at > Date.now() ? Infinity : sessionsMissing(new Date(at), new Date(), calendars.value.tse)
  /** Nothing has traded since, or it does now and has not for long. */
  const areGood = (at: number) =>
    missingOf(at) === 0 || (isOpen.value !== false && Date.now() - at < STALE_MS)
  /** Looking for what is saved, which takes no time worth a word. */
  const isReading = shallowRef(false)
  const query = useQuery({
    queryKey: KEY,
    queryFn: async ({ signal }) => {
      fetched.value = null
      const before = client.getQueryData<KeptHours>(KEY)
      isReading.value = true
      // One day behind they do while newer ones come; more than that they are of another week.
      const saved = await withSavedHours(before, (at) => missingOf(at) <= 1).finally(() => {
        isReading.value = false
      })
      signal.throwIfAborted()
      if (saved && saved !== before) client.setQueryData(KEY, saved)
      return renewHours(saved, {
        isGood: areGood,
        holidays: toValue(holidays),
        signal,
        onProgress: (next) => {
          if (!signal.aborted) fetched.value = next
        },
      })
    },
    shallow: true,
    // What is saved needs no connection.
    networkMode: 'offlineFirst',
    enabled: computed(() => toValue(wanted) && toValue(ready)),
    staleTime: computed(() => {
      // The clock, as nothing else tells that the market has closed since.
      const time = now.value.getTime()
      return ({ state }: { state: { data?: KeptHours } }) =>
        time > 0 && Object.values(state.data?.of ?? {}).some(({ at }) => !areGood(at))
          ? 0
          : Infinity
    }),
    refetchInterval: computed(() => {
      const [open, looked, time] = [isOpen.value, toValue(venues), now.value.getTime()]
      return ({ state }: { state: { data?: KeptHours; status: string } }) => {
        if (!state.data) return state.status === 'error' && RETRY_MS
        const { of, failures } = state.data
        const ats = looked.map((venue) => (failures[venue] === undefined ? of[venue]?.at : null))
        if (ats.some((at) => at == null)) return RETRY_MS
        const oldest = Math.min(...ats.map(Number))
        // Also before the open, when quotes move already and no bar does.
        if (time > 0 && missingOf(oldest) === 0) return false
        if (open === false) return RETRY_MS
        // From when they were asked for, which may be well before this page was opened.
        return Math.max(1000, oldest + STALE_MS - Date.now())
      }
    }),
    structuralSharing: false,
    gcTime: 5 * 60_000,
  })
  const of = (venue: ListingVenue) => query.data.value?.of[venue]
  const failureOf = (venue: ListingVenue): unknown =>
    toValue(wanted) ? query.data.value?.failures[venue] : undefined
  const areNone = computed(() => toValue(wanted) && !toValue(venues).some(of))
  const awaiting = computed(
    () =>
      areNone.value ||
      (toValue(wanted) &&
        toValue(venues).some((venue) => !of(venue) && failureOf(venue) === undefined)),
  )
  return {
    of,
    /** Why there are none of an exchange, or not the latest. */
    failureOf,
    /** Wanted, and there are none of any exchange looked at. */
    areNone,
    /** Of one of them neither bars nor why not: they are on their way. */
    awaiting,
    /**
     * An exchange is to be left out for want of its bars: the other has some. While neither has,
     * only one that failed is.
     */
    isMissing: (venue: ListingVenue) =>
      toValue(wanted) && !of(venue) && (!areNone.value || failureOf(venue) !== undefined),
    isFetching: query.isFetching,
    /** Stocks in so far, while there is nothing to look at yet: fetched again, those there are do. */
    progress: computed(() =>
      awaiting.value && query.isFetching.value && !isReading.value
        ? (fetched.value ?? { stocks: 0, total: 0 })
        : null,
    ),
    /** When those looked at were fetched, the oldest of them. */
    at: computed(() => {
      if (!toValue(wanted)) return null
      const ats = toValue(venues).flatMap((venue) => of(venue)?.at ?? [])
      return ats.length > 0 ? new Date(Math.min(...ats)) : null
    }),
    /** Why there are none at all. */
    error: computed(() =>
      areNone.value && !query.isFetching.value
        ? (toValue(venues)
            .map(failureOf)
            .find((reason) => reason !== undefined) ?? query.error.value)
        : null,
    ),
    retry: () => {
      if (query.isFetching.value) return
      if (query.isError.value || toValue(venues).some(failureOf)) void query.refetch()
    },
  }
}
