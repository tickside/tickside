import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'

import type { Venue } from '@tickside/core/domain/instrument'
import { isQuoteWindow } from '@tickside/core/domain/market'

import { useMarketCalendars } from './calendars'

/**
 * A `refetchInterval` that follows the clock: `ms` while any of `venues` can move
 * (`isQuoteWindow`), else `false`. It is a reactive value re-checked every minute, not a
 * function: TanStack re-evaluates a function-valued interval only after a fetch or an options
 * change, so a `false` returned while the market was closed would never turn polling back on at
 * the open (a side panel left open from before the session would sit still).
 */
export function usePollWhileOpen(
  ms: number,
  venues: MaybeRefOrGetter<Iterable<Venue>>,
): ComputedRef<number | false> {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  return computed(() => {
    for (const venue of new Set(toValue(venues))) {
      if (isQuoteWindow(venue, now.value, calendars.value[venue])) return ms
    }
    return false
  })
}
