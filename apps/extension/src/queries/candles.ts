import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { realignNightBars } from '@tickside/core/compute/futures-night'
import { fetchYahooCandles } from '@tickside/core/data/sources/yahoo/chart'
import type { Candle, CandlePeriod } from '@tickside/core/domain/candle'
import { isInstrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { isQuoteWindow } from '@tickside/core/domain/market'

import { useMarketCalendars, type MarketCalendars } from './calendars'

/** Bars change at most once a minute (the last bar), whatever the period. */
export const CANDLE_POLL_MS = 60_000

export const candleKeys = {
  list: (period: CandlePeriod, ids: readonly InstrumentId[]) =>
    ['candles', period, ids.toSorted().join('|')] as const,
}

function pollWhileOpen(ids: readonly InstrumentId[], calendars: MarketCalendars) {
  const now = new Date()
  const open = ids.some((id) => {
    const venue = venueOf(id)
    return isQuoteWindow(venue, now, calendars[venue])
  })
  return open ? CANDLE_POLL_MS : false
}

/**
 * OHLCV bars of one period for many instruments in one Yahoo request, refreshed every minute while
 * any of their markets can move. Runs only when `enabled` (e.g. a sparkline column is visible).
 */
export function useCandles(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  period: MaybeRefOrGetter<CandlePeriod>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const calendars = useMarketCalendars()
  return useQuery({
    queryKey: computed(() => candleKeys.list(toValue(period), toValue(ids))),
    queryFn: ({ signal }) => fetchYahooCandles(toValue(ids), toValue(period), signal),
    enabled: computed(() => toValue(enabled) && toValue(ids).length > 0),
    staleTime: CANDLE_POLL_MS,
    placeholderData: keepPreviousData,
    refetchInterval: () => pollWhileOpen(toValue(ids), calendars.value),
    // Futures minute bars come back with misdated night sessions (compute/futures-night.ts).
    select: (data) => fixFuturesNights(data, toValue(period), calendars.value),
  })
}

function fixFuturesNights(
  data: Partial<Record<InstrumentId, Candle[]>>,
  period: CandlePeriod,
  calendars: MarketCalendars,
): Partial<Record<InstrumentId, Candle[]>> {
  if (!period.endsWith('m') || period === 'm') return data
  const result = { ...data }
  for (const [id, bars] of Object.entries(data)) {
    if (bars && isInstrumentId(id) && venueOf(id) === 'fut') {
      result[id] = realignNightBars(bars, calendars.fut ?? new Set())
    }
  }
  return result
}

/** Today's 1-minute bars (sparklines, intraday chart). */
export function useIntradayCandles(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  return useCandles(ids, '1m', enabled)
}
