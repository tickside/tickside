import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooNews } from '@/data/sources/yahoo/news'
import { hasNewsFeed } from '@/domain/news'
import type { InstrumentId } from '@/domain/instrument'

/** Headlines for a Taiwan security; refreshed at most every 10 minutes, never polled. */
export function useNews(id: MaybeRefOrGetter<InstrumentId>, enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => ['news', toValue(id)] as const),
    queryFn: ({ signal }) => fetchYahooNews(toValue(id), signal),
    enabled: computed(() => toValue(enabled) && hasNewsFeed(toValue(id))),
    staleTime: 10 * 60_000,
  })
}
