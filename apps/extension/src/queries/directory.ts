import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { searchYahooUs } from '@tickside/core/data/sources/yahoo/autocomplete'
import {
  looksLikeTicker,
  normalizeQuery,
  STATIC_ENTRIES,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'
import { fetchTaiwanDirectory } from '@tickside/core/services/directory'

const HOUR = 60 * 60_000

/**
 * Taiwan securities (TWSE + TPEx, ~2,400) plus the static indices and futures. Fetched only once
 * search is used (`enabled`), then kept for the day. One exchange failing still yields the other.
 */
export function useLocalDirectory(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: ['directory', 'tw'] as const,
    queryFn: ({ signal }): Promise<DirectoryEntry[]> => fetchTaiwanDirectory(signal),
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
