import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchTpexDirectory } from '@tickside/core/data/sources/tpex/mainboard-quotes'
import { fetchTwseDirectory } from '@tickside/core/data/sources/twse/stock-day-all'
import { searchYahooUs } from '@tickside/core/data/sources/yahoo/autocomplete'
import {
  looksLikeTicker,
  normalizeQuery,
  STATIC_ENTRIES,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'

const HOUR = 60 * 60_000

/**
 * Taiwan securities (TWSE + TPEx, ~2,400) plus the static indices and futures. Fetched only once
 * search is used (`enabled`), then kept for the day. One exchange failing still yields the other.
 */
export function useLocalDirectory(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: ['directory', 'tw'] as const,
    queryFn: async ({ signal }): Promise<DirectoryEntry[]> => {
      const [twse, tpex] = await Promise.allSettled([
        fetchTwseDirectory(signal),
        fetchTpexDirectory(signal),
      ])
      if (twse.status === 'rejected' && tpex.status === 'rejected') throw twse.reason
      return [
        ...STATIC_ENTRIES,
        ...(twse.status === 'fulfilled' ? twse.value : []),
        ...(tpex.status === 'fulfilled' ? tpex.value : []),
      ]
    },
    enabled: computed(() => toValue(enabled)),
    staleTime: 12 * HOUR,
    gcTime: 24 * HOUR,
    placeholderData: [...STATIC_ENTRIES],
  })
}

/** Remote US ticker lookup; runs only for latin queries. */
export function useUsSearch(query: MaybeRefOrGetter<string>) {
  const normalized = computed(() => normalizeQuery(toValue(query)))
  return useQuery({
    queryKey: computed(() => ['search', 'us', normalized.value] as const),
    queryFn: ({ signal }) => searchYahooUs(normalized.value, signal),
    enabled: computed(() => looksLikeTicker(normalized.value)),
    staleTime: HOUR,
  })
}
