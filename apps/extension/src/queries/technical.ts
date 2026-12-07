import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { dailyReference, type DailyReference } from '@tickside/core/compute/technical'
import { fetchYahooCandles } from '@tickside/core/data/sources/yahoo/chart'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'

/**
 * Daily history reduced to list-column context (compute/technical.ts). History only changes once
 * a day, so this is fetched once per half hour and never polled; the columns move with the live
 * quote instead. Runs only while a visible column needs it.
 */
export function useDailyReferences(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useQuery({
    queryKey: computed(() => ['technical', 'daily', toValue(ids).toSorted().join('|')] as const),
    queryFn: async ({ signal }) => {
      const list = toValue(ids)
      const bars = await fetchYahooCandles(list, 'd', signal)
      const result: Partial<Record<InstrumentId, DailyReference>> = {}
      for (const id of list) {
        const series = bars[id]
        if (series?.length) result[id] = dailyReference(series, marketOf(id).timeZone)
      }
      return result
    },
    enabled: computed(() => toValue(enabled) && toValue(ids).length > 0),
    staleTime: 30 * 60_000,
    // Adding one instrument refetches the list; keep the other rows' values meanwhile.
    placeholderData: keepPreviousData,
  })
}
