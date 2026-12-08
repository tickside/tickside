import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  fetchYahooSectorConstituents,
  fetchYahooSectorQuotes,
} from '@tickside/core/data/sources/yahoo/sectors'
import { sectorsOf, type Sector } from '@tickside/core/domain/sectors'

import { usePollWhileOpen } from './poll'

const SECTOR_POLL_MS = 15_000
const CONSTITUENT_POLL_MS = 30_000

/** All sector indices of one market in a single request, every 15 s during the session. */
export function useSectorQuotes(market: MaybeRefOrGetter<'tse' | 'otc'>) {
  const refetchInterval = usePollWhileOpen(SECTOR_POLL_MS, ['tse'])
  return useQuery({
    queryKey: computed(() => ['sectors', toValue(market)] as const),
    queryFn: ({ signal }) => fetchYahooSectorQuotes(sectorsOf(toValue(market)), signal),
    staleTime: SECTOR_POLL_MS,
    refetchInterval,
  })
}

/** A sector's constituents (one request per 30 stocks), every 30 s during the session. */
export function useSectorConstituents(sector: MaybeRefOrGetter<Sector>) {
  const refetchInterval = usePollWhileOpen(CONSTITUENT_POLL_MS, ['tse'])
  return useQuery({
    queryKey: computed(() => ['sector-constituents', toValue(sector).id] as const),
    queryFn: ({ signal }) => fetchYahooSectorConstituents(toValue(sector), signal),
    staleTime: CONSTITUENT_POLL_MS,
    refetchInterval,
  })
}
