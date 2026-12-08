import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooRanking } from '@tickside/core/data/sources/yahoo/rank'
import { isQuoteWindow } from '@tickside/core/domain/market'
import type { RankingKind, RankingMarket } from '@tickside/core/domain/ranking'

import { useMarketCalendars } from './calendars'

const LIVE_POLL_MS = 30_000
/** Institutional rankings are published once a day, after the close. */
const INSTITUTIONAL: ReadonlySet<RankingKind> = new Set(['foreign', 'trust', 'dealer'])

/** Top 30 of a ranking; live rankings refresh every 30 s during the Taiwan session. */
export function useRanking(
  kind: MaybeRefOrGetter<RankingKind>,
  market: MaybeRefOrGetter<RankingMarket>,
) {
  const calendars = useMarketCalendars()
  return useQuery({
    queryKey: computed(() => ['ranking', toValue(kind), toValue(market)] as const),
    queryFn: ({ signal }) => fetchYahooRanking(toValue(kind), toValue(market), signal),
    staleTime: computed(() => (INSTITUTIONAL.has(toValue(kind)) ? 60 * 60_000 : LIVE_POLL_MS)),
    refetchInterval: () => {
      if (INSTITUTIONAL.has(toValue(kind))) return false
      return isQuoteWindow('tse', new Date(), calendars.value.tse) ? LIVE_POLL_MS : false
    },
  })
}
