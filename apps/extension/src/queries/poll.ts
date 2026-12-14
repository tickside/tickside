import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

import type { Venue } from '@tickside/core/domain/instrument'
import { inPreOpenAuction, isQuoteWindow, MARKETS } from '@tickside/core/domain/market'

import { useMarketCalendars } from './calendars'

/**
 * A `refetchInterval` that follows the clock: `ms` while any of `venues` can move
 * (`isQuoteWindow`), else `false`. It is a reactive value re-checked every minute, not a
 * function: TanStack re-evaluates a function-valued interval only after a fetch or an options
 * change, so a `false` returned while the market was closed would never turn polling back on at
 * the open (a side panel left open from before the session would sit still).
 * `skipPreOpen`: not during a pre-open call auction (08:30–09:00 for Taiwan stocks), for figures
 * that only move with trades.
 */
export function usePollWhileOpen(
  ms: number,
  venues: MaybeRefOrGetter<Iterable<Venue>>,
  { skipPreOpen = false }: { skipPreOpen?: boolean } = {},
): ComputedRef<number | false> {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  return computed(() => {
    for (const venue of new Set(toValue(venues))) {
      const holidays = calendars.value[venue]
      if (!isQuoteWindow(venue, now.value, holidays)) continue
      if (skipPreOpen && inPreOpenAuction(MARKETS[venue], now.value, holidays)) continue
      return ms
    }
    return false
  })
}
