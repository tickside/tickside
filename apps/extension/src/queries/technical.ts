import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { dailyReference, type DailyReference } from '@tickside/core/compute/technical'
import { fetchYahooCandles } from '@tickside/core/data/sources/yahoo/chart'
import { rescalesOf } from '@tickside/core/compute/price-scale'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf } from '@tickside/core/domain/market'
import { listingVenueOf } from '@tickside/core/domain/market-day'

import { useAdjustmentRecords } from './adjustments'

/**
 * Daily history reduced to list-column context (compute/technical.ts). History only changes once
 * a day, so this is fetched once per half hour and never polled; the columns move with the live
 * quote instead. Runs only while a visible column needs it.
 *
 * `adjusted`: Taiwan stocks on today's price scale, as the exchange's reports have it so far.
 */
export function useDailyReferences(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean>,
  { adjusted = false }: { adjusted?: boolean } = {},
) {
  const { records } = useAdjustmentRecords(ids, () => adjusted && toValue(enabled))
  /** What the exchanges' reports have: once that is more, asked again. */
  const known = computed(
    () =>
      records.value &&
      [...records.value].map(([venue, one]) => `${venue}:${one?.to}:${one?.events.length}`).join(),
  )
  return useQuery({
    queryKey: computed(() =>
      adjusted
        ? (['technical', 'adjusted', toValue(ids).toSorted().join('|'), known.value] as const)
        : (['technical', 'daily', toValue(ids).toSorted().join('|')] as const),
    ),
    queryFn: async ({ signal }) => {
      const list = toValue(ids)
      const reported = records.value
      const bars = await fetchYahooCandles(list, 'd', signal)
      const result: Partial<Record<InstrumentId, DailyReference>> = {}
      for (const id of list) {
        const series = bars[id]
        if (!series?.length) continue
        const { timeZone } = marketOf(id)
        const listed = adjusted ? listingVenueOf(id) : null
        const rescales =
          listed &&
          rescalesOf(
            parseInstrumentId(id).code,
            { record: reported?.get(listed) ?? null, changes: [], payouts: [] },
            series,
            { period: 'd', timeZone },
          )
        result[id] = dailyReference(series, timeZone, rescales ?? undefined)
      }
      return result
    },
    enabled: computed(
      () =>
        toValue(enabled) && toValue(ids).length > 0 && (!adjusted || records.value !== undefined),
    ),
    staleTime: 30 * 60_000,
    // Adding one instrument refetches the list; keep the other rows' values meanwhile.
    placeholderData: keepPreviousData,
  })
}
