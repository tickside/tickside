import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, type ComputedRef } from 'vue'

import { venueOf, type InstrumentId, type Venue } from '@tickside/core/domain/instrument'
import { MARKETS, marketPhase, type MarketPhase } from '@tickside/core/domain/market'

import { useMarketCalendars } from './calendars'

/**
 * Current phase per venue (盤中 / 日盤 / 夜盤 / 未開盤 / 收盤 / 休市; US extended sessions are not
 * named, see `marketPhase`), re-evaluated every minute with the holiday calendars. Look an instrument up with `phaseOf(id)`.
 */
export function useMarketPhases(): ComputedRef<(id: InstrumentId) => MarketPhase> {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  return computed(() => {
    const at = now.value
    const phases = new Map<Venue, MarketPhase>()
    return (id: InstrumentId) => {
      const venue = venueOf(id)
      let phase = phases.get(venue)
      if (!phase) {
        phase = marketPhase(MARKETS[venue], at, calendars.value[venue])
        phases.set(venue, phase)
      }
      return phase
    }
  })
}
