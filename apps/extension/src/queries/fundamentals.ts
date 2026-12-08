import { keepPreviousData, useQuery } from '@tanstack/vue-query'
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

import { useMarketCalendars, type MarketCalendars } from './calendars'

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

export const extrasKeys = {
  /** Persisted (queries/persistence.ts): bump the version when `QuoteExtras` changes shape. */
  list: (ids: readonly InstrumentId[]) => ['extras', 1, ids.toSorted().join('|')] as const,
}

/**
 * Polling interval while a Taiwan market in the list can move, else `false`. US rows are left
 * out: Yahoo's stockList has none of the 盤中 figures for them (verified 2026-12-08: AAPL's
 * `avgPrice`, `inMarket`, `outMarket` and `previousVolume` are all null), so the US session alone
 * would refetch the whole list for nothing.
 */
export function extrasPollInterval(
  ids: readonly InstrumentId[],
  calendars: MarketCalendars,
  now = new Date(),
): number | false {
  const open = ids.some((id) => {
    const venue = venueOf(id)
    return venue !== 'us' && isQuoteWindow(venue, now, calendars[venue])
  })
  return open ? EXTRAS_POLL_MS : false
}

/**
 * The same statistics for a whole list in one query (core splits it into requests of 50), for
 * the watchlist's 盤中 columns. Runs only while `enabled` (a visible column needs it).
 */
export function useQuoteExtrasList(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  const calendars = useMarketCalendars()
  return useQuery({
    queryKey: computed(() => extrasKeys.list(toValue(ids))),
    queryFn: ({ signal }) => fetchYahooQuoteExtras(toValue(ids), signal),
    enabled: computed(() => toValue(enabled) && toValue(ids).length > 0),
    staleTime: EXTRAS_POLL_MS,
    // Adding one instrument refetches the list; keep the other rows' values meanwhile.
    placeholderData: keepPreviousData,
    refetchInterval: () => extrasPollInterval(toValue(ids), calendars.value),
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
