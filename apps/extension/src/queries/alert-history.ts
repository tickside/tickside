import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { MetricData } from '@/compute/alert-metrics'
import { intradayProfile, type IntradayProfile } from '@tickside/core/compute/intraday-profile'
import type { DailyHistory } from '@tickside/core/compute/stock-features/history'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  marketDate,
  marketOf,
  marketPhase,
  regularSessions,
  zonedClock,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import { fetchCandles } from '@tickside/core/services/candles'
import { fetchInstitutionalSeries, fetchMarginSeries } from '@tickside/core/services/chip-series'
import { listingVenueOf } from '@tickside/core/domain/market-day'
import { fetchDailyHistories } from '@tickside/core/services/stock-changes'
import { takeTurn } from '@/platform/exclusive'
import { marketDaysDb } from '@/platform/market-days-db'

import { useMarketCalendars } from './calendars'

/** History changes once a day; the editor only needs it while open. */
const HISTORY_STALE_MS = 30 * 60_000
/** Chip data costs a request per stock: the preview shows the first ones only. */
const CHIP_PREVIEW_IDS = 20

/**
 * The candle history K-line conditions are computed on, for the alert editor's preview: the same
 * history as the background's, fetched only for the levels the
 * chosen condition needs.
 */
const isTaiwanSecurity = (id: InstrumentId) =>
  (venueOf(id) === 'tse' || venueOf(id) === 'otc') && !isIndex(id)

/** One exchange at a time with the pages and the background, which want the same reports. */
async function fetchPreview(
  ids: readonly InstrumentId[],
  options: { holidays?: HolidayCalendar; signal: AbortSignal },
): Promise<Partial<Record<InstrumentId, DailyHistory>>> {
  const parts = await Promise.all(
    [...Map.groupBy(ids, listingVenueOf)].map(([venue, list]) => {
      const fetch = () => fetchDailyHistories(list, { venue, store: marketDaysDb, ...options })
      return venue === null
        ? fetch()
        : takeTurn(
            `price-adjustments:${venue}`,
            { signal: options.signal, onHandover: () => {} },
            fetch,
          )
    }),
  )
  return Object.assign({}, ...parts)
}

export function useAlertHistory(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  needs: MaybeRefOrGetter<ReadonlySet<MetricData>>,
) {
  const calendars = useMarketCalendars()
  const key = computed(() => toValue(ids).toSorted().join('|'))
  const daily = useQuery({
    queryKey: computed(() => ['alert-history', 'daily', key.value] as const),
    queryFn: ({ signal }) => fetchPreview(toValue(ids), { holidays: calendars.value.tse, signal }),
    enabled: computed(() => toValue(needs).has('daily') && toValue(ids).length > 0),
    staleTime: HISTORY_STALE_MS,
  })
  const intraday = useQuery({
    queryKey: computed(() => ['alert-history', '5m', key.value] as const),
    queryFn: ({ signal }) =>
      fetchCandles(toValue(ids), '5m', { signal, futuresHolidays: calendars.value.fut }),
    enabled: computed(() => toValue(needs).has('intraday') && toValue(ids).length > 0),
    staleTime: HISTORY_STALE_MS,
    select: (data) => {
      const profiles: Partial<Record<InstrumentId, IntradayProfile>> = {}
      const now = new Date()
      for (const id of toValue(ids)) {
        const candles = data[id]
        if (!candles?.length) continue
        const market = marketOf(id)
        // The preview compares the quote's own day: outside the session that is the last day
        // in the bars (after the close, on a weekend), which must stay out of its average.
        const trading = marketPhase(market, now, calendars.value[venueOf(id)]).trading
        const today = trading
          ? marketDate(venueOf(id), now)
          : zonedClock(new Date(candles.at(-1)!.time * 1000), market.timeZone).date
        const profile = intradayProfile(
          candles,
          market.timeZone,
          today,
          regularSessions(market)[0]!,
        )
        if (profile) profiles[id] = profile
      }
      return profiles
    },
  })
  const chipIds = computed(() => toValue(ids).filter(isTaiwanSecurity).slice(0, CHIP_PREVIEW_IDS))
  const chipKey = computed(() => chipIds.value.toSorted().join('|'))
  const institutional = useQuery({
    queryKey: computed(() => ['alert-history', 'institutional', chipKey.value] as const),
    queryFn: ({ signal }) => fetchInstitutionalSeries(chipIds.value, signal),
    enabled: computed(() => toValue(needs).has('institutional') && chipIds.value.length > 0),
    staleTime: HISTORY_STALE_MS,
  })
  const margin = useQuery({
    queryKey: computed(() => ['alert-history', 'margin', chipKey.value] as const),
    queryFn: ({ signal }) => fetchMarginSeries(chipIds.value, signal),
    enabled: computed(() => toValue(needs).has('margin') && chipIds.value.length > 0),
    staleTime: HISTORY_STALE_MS,
  })
  return {
    daily: computed(() => daily.data.value ?? {}),
    intraday: computed(() => intraday.data.value ?? {}),
    institutional: computed(() => institutional.data.value ?? {}),
    margin: computed(() => margin.data.value ?? {}),
    loading: computed(
      () =>
        daily.isFetching.value ||
        intraday.isFetching.value ||
        institutional.isFetching.value ||
        margin.isFetching.value,
    ),
  }
}
