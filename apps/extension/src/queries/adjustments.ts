import { useQueries, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import {
  listingVenueOf,
  type AdjustmentRecord,
  type ListingVenue,
} from '@tickside/core/domain/market-day'
import { latestDue } from '@tickside/core/domain/publication'

import { useMarketCalendars } from './calendars'

/*
 * The exchanges' price adjustments, for whatever goes by adjusted prices. Its own module: the
 * watchlist's first chunk has it, so what fetches and stores them is loaded when first asked for.
 */

/** A failed request, or a day that is due but not out: ask again, ever less often. */
export const RETRY_MS = 5 * 60_000
const RETRY_MAX_MS = 2 * 60 * 60_000
/** After `tries`: a delisted stock never answers, a day the market closed for never comes. */
export const retryAfter = (tries: number) =>
  Math.min(RETRY_MS * 2 ** Math.max(0, tries - 1), RETRY_MAX_MS)
/**
 * Kept as long as `persistence.ts` keeps them: opening a security, or another group, drops these
 * queries' observers, and collected ones would be fetched again (and leave the stored cache).
 */
export const PRICES_KEPT_MS = 12 * 60 * 60_000

const reports = async () => {
  const [{ refreshAdjustments }, { marketDaysDb }, { takeTurn }] = await Promise.all([
    import('@tickside/core/services/stock-changes'),
    import('@/platform/market-days-db'),
    import('@/platform/exclusive'),
  ])
  return { refreshAdjustments, marketDaysDb, takeTurn }
}

/** Moves when a day's closes are due, and again in the evening, by when they are final. */
export const settledOn = (now: Date, holidays: HolidayCalendar | undefined) =>
  [latestDue('marketDays', now, holidays), latestDue('marketDaysFinal', now, holidays)].join('|')

/**
 * One round of an exchange's price adjustments, after which `marketDaysDb` has them, serves every
 * group and page. The popup and the side panel would ask for the same ones: one at a time.
 */
export const askAdjustments = (
  client: QueryClient,
  venue: ListingVenue,
  settled: string,
  holidays: HolidayCalendar | undefined,
) =>
  client.fetchQuery({
    queryKey: ['price-adjustments', venue, settled],
    queryFn: async ({ signal }) =>
      (await reports()).takeTurn(
        `price-adjustments:${venue}`,
        { signal, onHandover: () => {} },
        async () => {
          const { refreshAdjustments, marketDaysDb } = await reports()
          await refreshAdjustments(venue, { store: marketDaysDb, holidays, signal })
          return true
        },
      ),
    staleTime: Infinity,
    gcTime: PRICES_KEPT_MS,
  })

/**
 * What the exchanges reported of the price scales of `ids` (ex-dividends, reductions) over some 14
 * months, by exchange. What is known already comes at once; the exchange's reports, a minute or two
 * the first time, follow. Nothing but Taiwan stocks have any.
 */
export function useAdjustmentRecords(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const client = useQueryClient()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const calendars = useMarketCalendars()
  const settled = computed(() => settledOn(now.value, calendars.value.tse))
  const byVenue = computed(() => {
    const groups = new Map<ListingVenue, InstrumentId[]>()
    for (const id of toValue(enabled) ? toValue(ids) : []) {
      const venue = listingVenueOf(id)
      if (venue) groups.set(venue, [...(groups.get(venue) ?? []), id])
    }
    return [...groups]
  })
  const rounds = useQueries({
    queries: computed(() =>
      byVenue.value.map(([venue]) => ({
        queryKey: ['price-adjustments-in', venue, settled.value] as const,
        queryFn: () => askAdjustments(client, venue, settled.value, calendars.value.tse),
        staleTime: Infinity,
        gcTime: PRICES_KEPT_MS,
        refetchInterval: ({ state }: { state: { status: string; errorUpdateCount: number } }) =>
          state.status === 'error' ? retryAfter(state.errorUpdateCount) : false,
      })),
    ),
  })
  const known = useQueries({
    queries: computed(() =>
      byVenue.value.map(([venue, list], i) => {
        const codes = list.map((id) => parseInstrumentId(id).code).toSorted()
        return {
          // Read again once the round is over.
          queryKey: [
            'adjustment-record',
            venue,
            codes.join('|'),
            settled.value,
            rounds.value[i]?.isSuccess ?? false,
          ] as const,
          queryFn: async (): Promise<AdjustmentRecord | null> => {
            const { marketDaysDb } = await import('@/platform/market-days-db')
            const record = await marketDaysDb.adjustments(venue)
            const wanted = new Set(codes)
            return (
              record && { ...record, events: record.events.filter(({ code }) => wanted.has(code)) }
            )
          },
          staleTime: Infinity,
          // Those of other securities are none of these.
          placeholderData: (
            before: AdjustmentRecord | null | undefined,
            query?: { queryKey: readonly unknown[] },
          ) => (query?.queryKey[2] === codes.join('|') ? before : undefined),
        }
      }),
    ),
  })
  return {
    /** `undefined` for a moment, until what is known has been read; `null` where nothing is. */
    records: computed(() => {
      const all = new Map<ListingVenue, AdjustmentRecord | null>()
      for (const [i, [venue]] of byVenue.value.entries()) {
        const one = known.value[i]
        const data = one?.isError ? null : one?.data
        if (data === undefined) return undefined
        all.set(venue, data)
      }
      return all
    }),
    /** `missing`: an ex-dividend may still pass for a fall. */
    state: computed((): 'all' | 'coming' | 'missing' => {
      const each = [...rounds.value, ...known.value]
      if (each.some(({ isError }) => isError)) return 'missing'
      return rounds.value.every(({ isSuccess }) => isSuccess) ? 'all' : 'coming'
    }),
  }
}
