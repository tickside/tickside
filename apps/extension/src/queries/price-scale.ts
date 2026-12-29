import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { rescalesOf, type Rescales } from '@tickside/core/compute/price-scale'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketOf, taipeiDate } from '@tickside/core/domain/market'
import { listingVenueOf, type PriceAdjustment } from '@tickside/core/domain/market-day'
import { fetchShareChanges } from '@tickside/core/services/price-scale'

import { useDividendHistory } from './company-history'
import { retryAfter, useAdjustmentRecords } from './adjustments'

const NONE: Rescales = []
/** The last 14 months are in the exchange's own reports: these are for the years before. */
const SHARE_CHANGES_STALE_MS = 7 * 24 * 60 * 60_000

/**
 * The changes of one security's price scale over all of its chart (docs/decisions/0033): the
 * exchange's reports for the last 14 months, before that its dividends, and the exchange's
 * reductions and splits since 2011. Nothing but a Taiwan stock has any.
 */
export function usePriceScale(
  id: MaybeRefOrGetter<InstrumentId>,
  chart: {
    period: MaybeRefOrGetter<CandlePeriod>
    /** As traded. */
    bars: MaybeRefOrGetter<readonly Candle[]>
  },
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const venue = computed(() => (toValue(enabled) ? listingVenueOf(toValue(id)) : null))
  const wanted = computed(() => venue.value !== null)
  const reports = useAdjustmentRecords(() => [toValue(id)], wanted)
  // On the key of 基本〔股利〕, which has the same ones.
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const dividends = useDividendHistory(id, () => taipeiDate(now.value), wanted)
  const shares = useQuery({
    queryKey: computed(() => ['share-changes', venue.value] as const),
    queryFn: async ({ signal }): Promise<PriceAdjustment[]> =>
      (await fetchShareChanges(venue.value!, {}, signal)).map(
        ({ code, date, before, reference }) => ({ code, date, before, reference }),
      ),
    enabled: wanted,
    staleTime: SHARE_CHANGES_STALE_MS,
    // For every stock of the exchange, and up to 12 seconds to have again.
    gcTime: SHARE_CHANGES_STALE_MS,
    refetchInterval: ({ state }) =>
      state.status === 'error' ? retryAfter(state.errorUpdateCount) : false,
  })
  const rescales = computed((): Rescales | undefined => {
    if (venue.value === null) return NONE
    const history = dividends.data.value
    // Not drawn before both are in, or the chart would change its shape before the eyes.
    if (reports.records.value === undefined || (!history && !dividends.isError.value))
      return undefined
    return rescalesOf(
      parseInstrumentId(toValue(id)).code,
      {
        record: reports.records.value.get(venue.value) ?? null,
        changes: shares.data.value ?? [],
        payouts: history?.payouts ?? [],
      },
      toValue(chart.bars),
      {
        period: toValue(chart.period),
        timeZone: marketOf(toValue(id)).timeZone,
      },
    )
  })
  return {
    /** Oldest first; `undefined` until what there is to go by has been read. */
    data: rescales,
    /** `missing`: an ex-dividend or a reduction may still pass for a fall or a jump. */
    state: computed((): 'all' | 'coming' | 'missing' => {
      if (venue.value === null) return 'all'
      const long = toValue(chart.period) === 'w' || toValue(chart.period) === 'm'
      // The reports have everything of the last 14 months, which is nearly all that days show.
      // Until they are in, which can take minutes, the other two have it but for new shares sold.
      if (!long && reports.state.value === 'all') return 'all'
      const others = [dividends, shares]
      if (others.every(({ data }) => data.value !== undefined)) return 'all'
      const failed = others.some(({ data, isError }) => !data.value && isError.value)
      return failed && (long || reports.state.value === 'missing') ? 'missing' : 'coming'
    }),
  }
}
