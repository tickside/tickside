import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

import { fetchMisQuotes } from '@/data/sources/mis/stock-info'
import { fetchYahooQuotes } from '@/data/sources/yahoo/stock-list'
import { venueOf, type InstrumentId } from '@/domain/instrument'
import { isQuoteWindow } from '@/domain/market'
import { mergeNewer, type Quote } from '@/domain/quote'

import { useMarketCalendars, type MarketCalendars } from './calendars'

export const QUOTE_POLL_MS = 5_000

type QuoteSource = 'mis' | 'yahoo'
type QuoteMap = Record<InstrumentId, Quote>

/** TWSE/TPEx come from MIS (closest to real time); futures and US stocks from Yahoo. */
export function quoteSourceOf(id: InstrumentId): QuoteSource {
  const venue = venueOf(id)
  return venue === 'tse' || venue === 'otc' ? 'mis' : 'yahoo'
}

const FETCHERS: Record<
  QuoteSource,
  (ids: InstrumentId[], signal: AbortSignal) => Promise<QuoteMap>
> = {
  mis: fetchMisQuotes,
  yahoo: fetchYahooQuotes,
}

export const quoteKeys = {
  all: ['quotes'] as const,
  list: (source: QuoteSource, ids: readonly InstrumentId[]) =>
    ['quotes', source, ids.toSorted().join('|')] as const,
}

function useSourceQuotes(
  source: QuoteSource,
  ids: ComputedRef<InstrumentId[]>,
  calendars: ComputedRef<MarketCalendars>,
) {
  const queryClient = useQueryClient()
  const key = computed(() => quoteKeys.list(source, ids.value))

  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const next = await FETCHERS[source](ids.value, signal)
      return mergeNewer(queryClient.getQueryData<QuoteMap>(key.value), next)
    },
    enabled: computed(() => ids.value.length > 0),
    // A remount (navigation, dev HMR) within one poll interval reuses the cache instead of
    // firing another request.
    staleTime: QUOTE_POLL_MS,
    refetchInterval: () => {
      const now = new Date()
      const inWindow = ids.value.some((id) => {
        const venue = venueOf(id)
        return isQuoteWindow(venue, now, calendars.value[venue])
      })
      return inWindow ? QUOTE_POLL_MS : false
    },
    placeholderData: keepPreviousData,
  })
}

/**
 * Live quotes for any mix of venues. Ids are split by source so each source gets one batched
 * request per poll, and each source polls only while one of its venues can move.
 */
export function useQuotes(ids: MaybeRefOrGetter<readonly InstrumentId[]>) {
  const bySource = computed(() => {
    const groups: Record<QuoteSource, InstrumentId[]> = { mis: [], yahoo: [] }
    for (const id of toValue(ids)) groups[quoteSourceOf(id)].push(id)
    return groups
  })
  const calendars = useMarketCalendars()
  const mis = useSourceQuotes(
    'mis',
    computed(() => bySource.value.mis),
    calendars,
  )
  const yahoo = useSourceQuotes(
    'yahoo',
    computed(() => bySource.value.yahoo),
    calendars,
  )

  return {
    data: computed<QuoteMap>(() => ({ ...mis.data.value, ...yahoo.data.value })),
    /** Per-source errors; one failing source does not hide the other's quotes. */
    errors: computed(() => ({ mis: mis.error.value, yahoo: yahoo.error.value })),
    /** First load in progress (disabled queries do not count). */
    isLoading: computed(() => mis.isLoading.value || yahoo.isLoading.value),
  }
}
