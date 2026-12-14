import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  fetchYahooConceptsOf,
  fetchYahooGroupConstituents,
  fetchYahooSectorConstituents,
  fetchYahooSectorQuotes,
  fetchYahooTopConcepts,
} from '@tickside/core/data/sources/yahoo/sectors'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { sectorsOf, type Sector } from '@tickside/core/domain/sectors'
import type { StockGroup } from '@tickside/core/domain/stock-groups'

import { usePollWhileOpen } from './poll'

const SECTOR_POLL_MS = 15_000
export const CONSTITUENT_POLL_MS = 30_000
const CONCEPTS_POLL_MS = 60_000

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

/**
 * A concept's, business group's or electronics industry's constituents, listed and OTC together
 * (one request per 30 stocks), every 30 s during the session. Only the open group is fetched.
 */
export function useGroupConstituents(group: MaybeRefOrGetter<StockGroup>) {
  const refetchInterval = usePollWhileOpen(CONSTITUENT_POLL_MS, ['tse', 'otc'])
  return useQuery({
    queryKey: computed(() => {
      const { kind, name } = toValue(group)
      return ['group-constituents', kind, name] as const
    }),
    queryFn: ({ signal }) => fetchYahooGroupConstituents(toValue(group), signal),
    staleTime: CONSTITUENT_POLL_MS,
    refetchInterval,
  })
}

/**
 * The concepts a listed or OTC stock is in: Yahoo's five with today's best change, so possibly
 * not all of them (`complete`). One small request while 基本〔公司〕 is shown; the changes and
 * which five move during the session, so every 60 s then. Not persisted: a stale ranking would
 * read as today's.
 */
export function useConceptsOf(id: MaybeRefOrGetter<InstrumentId>) {
  const refetchInterval = usePollWhileOpen(CONCEPTS_POLL_MS, ['tse', 'otc'])
  return useQuery({
    queryKey: computed(() => ['concepts-of', toValue(id)] as const),
    queryFn: ({ signal }) => fetchYahooConceptsOf(toValue(id), signal),
    staleTime: CONCEPTS_POLL_MS,
    refetchInterval,
  })
}

/**
 * Yahoo's five concepts with today's best change (one small request), every 30 s in session.
 * `enabled`: 類股〔概念〕 only needs it until its full ranking has arrived.
 */
export function useTopConcepts(enabled: MaybeRefOrGetter<boolean> = true) {
  const refetchInterval = usePollWhileOpen(CONSTITUENT_POLL_MS, ['tse', 'otc'])
  return useQuery({
    queryKey: ['top-concepts'] as const,
    queryFn: ({ signal }) => fetchYahooTopConcepts(signal),
    staleTime: CONSTITUENT_POLL_MS,
    refetchInterval,
    enabled: computed(() => toValue(enabled)),
  })
}
