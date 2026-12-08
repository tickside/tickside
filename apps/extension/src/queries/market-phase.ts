import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, type ComputedRef } from 'vue'

import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS, marketPhase, type MarketPhase } from '@tickside/core/domain/market'

import { useMarketCalendars } from './calendars'

/**
 * Current phase per venue (盤中 / 日盤 / 夜盤 / 未開盤 / 收盤 / 休市), re-evaluated every minute
 * with the holiday calendars. Look an instrument up with `phaseOf(id)`. US extended sessions
 * (盤前 / 盤後 / 夜間) are named only with `extended`, for a row or header that shows an
 * extended-hours price (ADR 0016): beside a regular close alone they would mislead.
 */
export function useMarketPhases(): ComputedRef<
  (id: InstrumentId, scope?: { extended?: boolean }) => MarketPhase
> {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  return computed(() => {
    const at = now.value
    const phases = new Map<string, MarketPhase>()
    return (id: InstrumentId, scope: { extended?: boolean } = {}) => {
      const venue = venueOf(id)
      const extended = scope.extended === true
      const key = extended ? `${venue}+` : venue
      let phase = phases.get(key)
      if (!phase) {
        phase = marketPhase(MARKETS[venue], at, calendars.value[venue], { extended })
        phases.set(key, phase)
      }
      return phase
    }
  })
}
