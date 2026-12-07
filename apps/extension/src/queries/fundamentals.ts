import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  fetchTpexExRights,
  fetchTpexValuation,
} from '@tickside/core/data/sources/tpex/fundamentals'
import {
  fetchTwseExRights,
  fetchTwseValuation,
} from '@tickside/core/data/sources/twse/fundamentals'
import { fetchYahooQuoteExtras } from '@tickside/core/data/sources/yahoo/stock-list'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { isQuoteWindow } from '@tickside/core/domain/market'

import { useMarketCalendars } from './calendars'

const EXTRAS_POLL_MS = 15_000
const DAILY_STALE_MS = 6 * 60 * 60_000

/** Average price, inside/outside volume, turnover… refreshed every 15 s while the market moves. */
export function useQuoteExtras(id: MaybeRefOrGetter<InstrumentId>) {
  const calendars = useMarketCalendars()
  return useQuery({
    queryKey: computed(() => ['quote-extras', toValue(id)] as const),
    queryFn: async ({ signal }) =>
      (await fetchYahooQuoteExtras([toValue(id)], signal))[toValue(id)] ?? null,
    staleTime: EXTRAS_POLL_MS,
    refetchInterval: () => {
      const venue = venueOf(toValue(id))
      return isQuoteWindow(venue, new Date(), calendars.value[venue]) ? EXTRAS_POLL_MS : false
    },
  })
}

/** Taiwan stocks only (TWSE / TPEx publish them); `null` venue = not applicable. */
function twMarket(id: InstrumentId): 'tse' | 'otc' | null {
  const venue = venueOf(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id) ? venue : null
}

/**
 * Daily valuation tables (P/E, yield, P/B; ~110–150 KB per market) and announced ex-rights dates,
 * fetched once per market per session and only when a Taiwan stock's detail page asks. Not
 * persisted across popup opens: the snapshot is rewritten on every quote refresh, and these
 * tables would double its size.
 */
export function useValuation(id: MaybeRefOrGetter<InstrumentId>) {
  const market = computed(() => twMarket(toValue(id)))
  const table = useQuery({
    queryKey: computed(() => ['valuation', market.value] as const),
    queryFn: ({ signal }) =>
      market.value === 'otc' ? fetchTpexValuation(signal) : fetchTwseValuation(signal),
    enabled: computed(() => market.value !== null),
    staleTime: DAILY_STALE_MS,
  })
  return {
    data: computed(() => table.data.value?.[toValue(id)] ?? null),
    isLoading: table.isLoading,
    isError: table.isError,
  }
}

export function useExRights(id: MaybeRefOrGetter<InstrumentId>) {
  const market = computed(() => twMarket(toValue(id)))
  const table = useQuery({
    queryKey: computed(() => ['exrights', market.value] as const),
    queryFn: ({ signal }) =>
      market.value === 'otc' ? fetchTpexExRights(signal) : fetchTwseExRights(signal),
    enabled: computed(() => market.value !== null),
    staleTime: DAILY_STALE_MS,
  })
  return {
    data: computed(() => table.data.value?.[toValue(id)] ?? []),
    isLoading: table.isLoading,
    isError: table.isError,
  }
}
