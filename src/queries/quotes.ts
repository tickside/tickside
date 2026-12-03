import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchMisQuotes } from '@/data/sources/mis/stock-info'
import { isQuoteWindow } from '@/domain/market-session'
import { mergeNewer, type Quote } from '@/domain/quote'
import type { SecurityId } from '@/domain/symbol'

export const QUOTE_POLL_MS = 5_000

export const quoteKeys = {
  all: ['quotes'] as const,
  list: (ids: readonly SecurityId[]) => ['quotes', ids.toSorted().join('|')] as const,
}

/**
 * Live quotes for a set of ids, fetched as one batched MIS request and polled only while the
 * market can move. Results are merged so an older snapshot never overwrites a newer one.
 */
export function useQuotes(ids: MaybeRefOrGetter<readonly SecurityId[]>) {
  const queryClient = useQueryClient()
  const key = computed(() => quoteKeys.list(toValue(ids)))

  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const next = await fetchMisQuotes(toValue(ids), signal)
      const previous = queryClient.getQueryData<Record<SecurityId, Quote>>(key.value)
      return mergeNewer(previous, next)
    },
    enabled: computed(() => toValue(ids).length > 0),
    refetchInterval: () => (isQuoteWindow(new Date()) ? QUOTE_POLL_MS : false),
    placeholderData: keepPreviousData,
  })
}
