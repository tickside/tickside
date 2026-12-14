import { useQuery } from '@tanstack/vue-query'

import type { HolidayCalendar } from '@tickside/core/domain/market'
import { fetchConceptRanking } from '@tickside/core/services/concept-ranking'

import { useMarketCalendars } from './calendars'
import { usePollWhileOpen } from './poll'
import { lastClosedSession, settledAt, tradingFiguresLive } from './session-dates'

export type { ConceptRanking } from '@tickside/core/services/concept-ranking'
export type { GroupChange } from '@tickside/core/data/sources/yahoo/sectors'

/**
 * Every Yahoo concept ranked (data-sources §8.2.2): 41 Yahoo requests and about 15 s a round,
 * sharing Yahoo's queue with the quotes. So it polls slowly, and only while the list is on screen.
 */
export const CONCEPT_RANKING_POLL_MS = 3 * 60_000

export const conceptRankingKeys = {
  /** Persisted (queries/persistence.ts): bump the version when `ConceptRanking` changes shape. */
  all: ['concept-ranking', 1] as const,
}

/**
 * How long an answer fetched at `updatedAt` stays fresh at `now`: one poll interval while Taiwan
 * stocks trade; outside that (the pre-open auction included), for good once it was fetched after the last session settled
 * (the figures no longer change until the next session), else not at all.
 */
export function conceptRankingStaleMs(
  updatedAt: number,
  now: Date,
  holidays?: HolidayCalendar,
): number {
  if (tradingFiguresLive(now, holidays)) return CONCEPT_RANKING_POLL_MS
  return updatedAt >= settledAt(lastClosedSession(now, holidays)) ? Infinity : 0
}

/**
 * 類股〔概念〕's ranking of all 101 concepts, today's and the 20-day change. Persisted, so a popup
 * opened later shows the last ranking (with its time) at once instead of 15 s of placeholders.
 */
export function useConceptRanking() {
  const calendars = useMarketCalendars()
  return useQuery({
    queryKey: conceptRankingKeys.all,
    queryFn: ({ signal }) => fetchConceptRanking(signal),
    staleTime: (query) =>
      conceptRankingStaleMs(query.state.dataUpdatedAt, new Date(), calendars.value.tse),
    // Not before the open: nothing trades, and 41 requests every 3 minutes would buy nothing.
    refetchInterval: usePollWhileOpen(CONCEPT_RANKING_POLL_MS, ['tse', 'otc'], {
      skipPreOpen: true,
    }),
  })
}
