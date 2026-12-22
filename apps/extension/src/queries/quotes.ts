import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

import { extendedQuoteOf } from '@tickside/core/compute/extended-hours'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { mergeNewer, type ExtendedTrade, type Quote } from '@tickside/core/domain/quote'
import {
  fetchQuoteGroup,
  quoteGroupOf,
  type QuoteGroup,
  type QuoteGroupKey,
  type QuoteSource,
} from '@tickside/core/services/quotes'

import { extendedIds, useExtendedTrades } from './extended-quotes'
import { usePollWhileOpen } from './poll'

export const QUOTE_POLL_MS = 5_000

type QuoteMap = Record<InstrumentId, Quote>

export { quoteGroupOf }

export const quoteKeys = {
  all: ['quotes'] as const,
  list: (group: QuoteGroupKey, ids: readonly InstrumentId[]) =>
    ['quotes', group, ids.toSorted().join('|')] as const,
}

/**
 * The quotes to keep after an answer: guarded against an older snapshot only when the previous
 * answer came from the same source, since MIS's and Yahoo's quote times mean different things
 * (core `QuoteGroup.source`). After a switch of source, or on the first answer since mounting
 * (the cache may hold another day's or another source's quotes), the answer is taken as it is.
 */
export function nextQuotes(
  previous: QuoteMap | undefined,
  previousSource: QuoteSource | undefined,
  answer: QuoteGroup,
): QuoteMap {
  return previousSource === answer.source ? mergeNewer(previous, answer.quotes) : answer.quotes
}

function useGroupQuotes(
  group: QuoteGroupKey,
  ids: ComputedRef<InstrumentId[]>,
  pollMs = QUOTE_POLL_MS,
) {
  const queryClient = useQueryClient()
  const key = computed(() => quoteKeys.list(group, ids.value))
  let lastSource: QuoteSource | undefined

  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const answer = await fetchQuoteGroup(group, ids.value, signal)
      const kept = nextQuotes(queryClient.getQueryData<QuoteMap>(key.value), lastSource, answer)
      lastSource = answer.source
      return kept
    },
    enabled: computed(() => ids.value.length > 0),
    // A remount (navigation, dev HMR) within one poll interval reuses the cache instead of
    // firing another request.
    staleTime: pollMs,
    refetchInterval: usePollWhileOpen(pollMs, () => ids.value.map(venueOf)),
    placeholderData: keepPreviousData,
  })
}

export interface QuoteOptions {
  /**
   * Give US securities their last extended-hours trade (`Quote.extended`) while the Nasdaq
   * permission is granted (ADR 0016). Only for screens that show it: it polls Nasdaq.
   */
  extended?: boolean
  /**
   * Poll interval when not the default 5 s: long member lists (a CMoney group has up to ~170)
   * poll as slowly as the other constituent pages, so they do not crowd the watchlist out of
   * Yahoo's budget.
   */
  pollMs?: number
}

/**
 * Live quotes for any mix of venues. Ids are split into core's quote groups (Taiwan securities,
 * everything else) so each group gets one batched request per poll, polls only while one of its
 * venues can move, and falls back on its own.
 */
export function useQuotes(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  options: QuoteOptions = {},
) {
  const byGroup = computed(() => {
    const groups: Record<QuoteGroupKey, InstrumentId[]> = { tw: [], other: [] }
    for (const id of toValue(ids)) groups[quoteGroupOf(id)].push(id)
    return groups
  })
  const tw = useGroupQuotes(
    'tw',
    computed(() => byGroup.value.tw),
    options.pollMs,
  )
  const other = useGroupQuotes(
    'other',
    computed(() => byGroup.value.other),
    options.pollMs,
  )

  const extended = useExtendedTrades(ids, options.extended === true)
  // Each regular quote and trade pair is merged once, so a quote that did not change keeps its
  // object when another source's poll recomputes the map.
  const merges = new WeakMap<Quote, { trade: ExtendedTrade; quote: Quote }>()

  return {
    data: computed<QuoteMap>(() => {
      const quotes: QuoteMap = { ...tw.data.value, ...other.data.value }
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
    /** Per-group errors; one failing group does not hide the other's quotes. */
    errors: computed(() => ({ tw: tw.error.value, other: other.error.value })),
    /** First load in progress (disabled queries do not count). */
    isLoading: computed(() => tw.isLoading.value || other.isLoading.value),
    /** The answer for these very ids is still to come (what shows may be another list's). */
    awaiting: computed(() => {
      const waiting = (group: QuoteGroupKey, query: typeof tw) =>
        // Without ids the query is off, and keeps standing in for the last list forever.
        byGroup.value[group].length > 0 && (query.isLoading.value || query.isPlaceholderData.value)
      return waiting('tw', tw) || waiting('other', other)
    }),
    refetch: () => Promise.all([tw.refetch(), other.refetch(), extended.refetch()]),
  }
}
