import { useQueries, useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { searchYahooUs } from '@tickside/core/data/sources/yahoo/autocomplete'
import {
  looksLikeTicker,
  normalizeQuery,
  STATIC_ENTRIES,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'
import { fetchTaiwanDirectory, type TaiwanDirectory } from '@tickside/core/services/directory'

const HOUR = 60 * 60_000
const DEGRADED_STALE_MS = 5 * 60_000

/**
 * Taiwan securities (TWSE + TPEx, ~2,400) plus the static indices and futures. Fetched only once
 * search is used (`enabled`), then kept for half a day. One exchange failing still yields the
 * other, but that partial list goes stale after a few minutes so the next search retries.
 */
export function useLocalDirectory(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    ...directoryOptions(enabled),
    select: (data): DirectoryEntry[] => data.entries,
  })
}

/** The same list with the exchanges it lacks (`missing`), for screens that must tell a gap. */
export function useTaiwanDirectory(enabled: MaybeRefOrGetter<boolean>) {
  return useQuery(directoryOptions(enabled))
}

function directoryOptions(enabled: MaybeRefOrGetter<boolean>) {
  return {
    // v2: the data became `TaiwanDirectory`; a persisted v1 array must not be read as one.
    queryKey: ['directory', 'tw', 2] as const,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<TaiwanDirectory> =>
      fetchTaiwanDirectory(signal),
    enabled: computed(() => toValue(enabled)),
    staleTime: (query: { state: { data?: TaiwanDirectory } }) =>
      directoryStaleTime(query.state.data),
    gcTime: 24 * HOUR,
    placeholderData: { entries: [...STATIC_ENTRIES], missing: [] },
  }
}

/** A partial list (an exchange failed) is retried after a few minutes; a full one keeps 12 hours. */
export function directoryStaleTime(data: TaiwanDirectory | undefined): number {
  return data && data.missing.length > 0 ? DEGRADED_STALE_MS : 12 * HOUR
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

/** What `useUsTickers` knows about one ticker: Yahoo's results, a failure, or still asking. */
export type UsTickerAnswer =
  | { status: 'done'; results: DirectoryEntry[] }
  | { status: 'failed' }
  | { status: 'pending' }

/**
 * Looks up several typed tickers at once (a pasted list), each as its own query under the same
 * key as `useUsSearch`, so a ticker already searched is not asked again. Only latin tokens reach
 * here; the caller decides which result, if any, is an exact match.
 */
export function useUsTickers(tickers: MaybeRefOrGetter<readonly string[]>) {
  const normalized = computed(() => [...new Set(toValue(tickers).map(normalizeQuery))])
  const results = useQueries({
    queries: computed(() =>
      normalized.value.map((ticker) => ({
        queryKey: ['search', 'us', ticker] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) => searchYahooUs(ticker, signal),
        enabled: looksLikeTicker(ticker),
        staleTime: HOUR,
        retry: 1,
      })),
    ),
  })
  return computed(
    () =>
      new Map(
        normalized.value.map((ticker, index): [string, UsTickerAnswer] => {
          const query = results.value[index]
          if (query?.data) return [ticker, { status: 'done', results: query.data }]
          if (query?.isError) return [ticker, { status: 'failed' }]
          return [ticker, { status: 'pending' }]
        }),
      ),
  )
}
