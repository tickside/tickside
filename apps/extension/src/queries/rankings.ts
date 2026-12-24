import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooRanking } from '@tickside/core/data/sources/yahoo/rank'
import type { RankingKind, RankingMarket } from '@tickside/core/domain/ranking'

import { usePollWhileOpen } from './poll'

const LIVE_POLL_MS = 30_000
/** Institutional rankings are published once a day, after the close. */
const INSTITUTIONAL: ReadonlySet<RankingKind> = new Set(['foreign', 'trust', 'dealer'])

/**
 * The first `count` places of a ranking, as one list: a refresh asks for all of them again.
 * Past 100 places that takes more than one request, and each is Yahoo's snapshot of its own
 * moment (core `fetchYahooRanking`). Live rankings refresh every 30 s during the Taiwan session.
 */
export function useRanking(
  kind: MaybeRefOrGetter<RankingKind>,
  market: MaybeRefOrGetter<RankingMarket>,
  count: MaybeRefOrGetter<number>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const live = usePollWhileOpen(LIVE_POLL_MS, ['tse'])
  return useQuery({
    queryKey: computed(() => ['ranking', toValue(kind), toValue(market), toValue(count)] as const),
    queryFn: ({ queryKey: [, k, m, n], signal }) => fetchYahooRanking(k, m, { count: n }, signal),
    enabled: computed(() => toValue(enabled)),
    staleTime: computed(() => (INSTITUTIONAL.has(toValue(kind)) ? 60 * 60_000 : LIVE_POLL_MS)),
    refetchInterval: computed(() => (INSTITUTIONAL.has(toValue(kind)) ? false : live.value)),
  })
}
