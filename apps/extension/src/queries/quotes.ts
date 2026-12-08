import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

import { extendedQuoteOf } from '@tickside/core/compute/extended-hours'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { mergeNewer, type ExtendedTrade, type Quote } from '@tickside/core/domain/quote'
import { fetchQuoteGroup, quoteSourceOf, type QuoteSource } from '@tickside/core/services/quotes'

import { extendedIds, useExtendedTrades } from './extended-quotes'
import { usePollWhileOpen } from './poll'

export const QUOTE_POLL_MS = 5_000

type QuoteMap = Record<InstrumentId, Quote>

export { quoteSourceOf }

export const quoteKeys = {
  all: ['quotes'] as const,
  list: (source: QuoteSource, ids: readonly InstrumentId[]) =>
    ['quotes', source, ids.toSorted().join('|')] as const,
}

function useSourceQuotes(source: QuoteSource, ids: ComputedRef<InstrumentId[]>) {
  const queryClient = useQueryClient()
  const key = computed(() => quoteKeys.list(source, ids.value))

  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const { quotes: next } = await fetchQuoteGroup(source, ids.value, signal)
      return mergeNewer(queryClient.getQueryData<QuoteMap>(key.value), next)
    },
    enabled: computed(() => ids.value.length > 0),
    // A remount (navigation, dev HMR) within one poll interval reuses the cache instead of
    // firing another request.
    staleTime: QUOTE_POLL_MS,
    refetchInterval: usePollWhileOpen(QUOTE_POLL_MS, () => ids.value.map(venueOf)),
    placeholderData: keepPreviousData,
  })
}

export interface QuoteOptions {
  /**
   * Give US securities their last extended-hours trade (`Quote.extended`) while the Nasdaq
   * permission is granted (ADR 0016). Only for screens that show it: it polls Nasdaq.
   */
  extended?: boolean
}

/**
 * Live quotes for any mix of venues. Ids are split by source so each source gets one batched
 * request per poll, and each source polls only while one of its venues can move.
 */
export function useQuotes(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  options: QuoteOptions = {},
) {
  const bySource = computed(() => {
    const groups: Record<QuoteSource, InstrumentId[]> = { mis: [], yahoo: [] }
    for (const id of toValue(ids)) groups[quoteSourceOf(id)].push(id)
    return groups
  })
  const mis = useSourceQuotes(
    'mis',
    computed(() => bySource.value.mis),
  )
  const yahoo = useSourceQuotes(
    'yahoo',
    computed(() => bySource.value.yahoo),
  )

  const extended = useExtendedTrades(ids, options.extended === true)
  // Each regular quote and trade pair is merged once, so a quote that did not change keeps its
  // object when another source's poll recomputes the map.
  const merges = new WeakMap<Quote, { trade: ExtendedTrade; quote: Quote }>()

  return {
    data: computed<QuoteMap>(() => {
      const quotes: QuoteMap = { ...mis.data.value, ...yahoo.data.value }
      const trades = extended.data.value
      if (!trades) return quotes
      for (const id of extendedIds(Object.values(quotes).map((quote) => quote.id))) {
        const quote = quotes[id]!
        const trade = trades[id]
        if (!trade) continue
        const known = merges.get(quote)
        if (known?.trade === trade) {
          quotes[id] = known.quote
          continue
        }
        const value = extendedQuoteOf(quote, trade)
        if (!value) continue
        const merged = { ...quote, extended: value }
        merges.set(quote, { trade, quote: merged })
        quotes[id] = merged
      }
      return quotes
    }),
    /** Per-source errors; one failing source does not hide the other's quotes. */
    errors: computed(() => ({ mis: mis.error.value, yahoo: yahoo.error.value })),
    /** First load in progress (disabled queries do not count). */
    isLoading: computed(() => mis.isLoading.value || yahoo.isLoading.value),
    refetch: () => Promise.all([mis.refetch(), yahoo.refetch(), extended.refetch()]),
  }
}
