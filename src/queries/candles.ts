import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooCandles } from '@/data/sources/yahoo/chart'
import { venueOf, type InstrumentId } from '@/domain/instrument'
import { isQuoteWindow } from '@/domain/market'

import { useMarketCalendars } from './calendars'

export const INTRADAY_POLL_MS = 60_000

export const candleKeys = {
  intraday: (ids: readonly InstrumentId[]) => ['candles', '1m', ids.toSorted().join('|')] as const,
}

/**
 * Today's 1-minute bars for many instruments in one Yahoo request, refreshed every minute while
 * any of their markets can move. Only runs when `enabled` (e.g. a sparkline column is visible).
 */
export function useIntradayCandles(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const calendars = useMarketCalendars()
  return useQuery({
    queryKey: computed(() => candleKeys.intraday(toValue(ids))),
    queryFn: ({ signal }) => fetchYahooCandles(toValue(ids), '1m', signal),
    enabled: computed(() => toValue(enabled) && toValue(ids).length > 0),
    staleTime: INTRADAY_POLL_MS,
    placeholderData: keepPreviousData,
    refetchInterval: () => {
      const now = new Date()
      const inWindow = toValue(ids).some((id) => {
        const venue = venueOf(id)
        return isQuoteWindow(venue, now, calendars.value[venue])
      })
      return inWindow ? INTRADAY_POLL_MS : false
    },
  })
}
