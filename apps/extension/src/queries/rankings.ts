import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooRanking } from '@tickside/core/data/sources/yahoo/rank'
import { taipeiDate } from '@tickside/core/domain/market'
import { postCloseDue } from '@tickside/core/domain/publication'
import type { Ranking, RankingKind, RankingMarket } from '@tickside/core/domain/ranking'

import { usePollWhileOpen } from './poll'
import { usePostClose, type PostCloseSource } from './post-close'

const LIVE_POLL_MS = 30_000

type RankingKey = `${RankingKind}|${RankingMarket}|${number}`
const keyOf = (kind: RankingKind, market: RankingMarket, count: number): RankingKey =>
  `${kind}|${market}|${count}`
const INSTITUTIONAL = ['foreign', 'trust', 'dealer'] as const satisfies readonly RankingKind[]
const MARKETS = ['tse', 'otc', 'all'] as const satisfies readonly RankingMarket[]

/** What institutions bought most is published once a day, after the close: kept until the next. */
const institutionalRanking: PostCloseSource<Ranking, RankingKey> = {
  name: 'institutional-ranking',
  shape: 1,
  fetch: async (_client, key, signal) => {
    const [of, where, count] = key.split('|')
    const [kind, market] = [INSTITUTIONAL.find((k) => k === of), MARKETS.find((m) => m === where)]
    if (!kind || !market) throw new Error(`not an institutional ranking: ${key}`)
    return { data: await fetchYahooRanking(kind, market, { count: Number(count) }, signal) }
  },
  // 0 when Yahoo does not say of which day it is.
  asOf: ({ asOf }) => (asOf > 0 ? taipeiDate(new Date(asOf)) : ''),
  due: (known, now, holidays) => postCloseDue('institutionalRanking', known, now, holidays),
}

/**
 * The first `count` places of a ranking, as one list: a refresh asks for all of them again.
 * Past 100 places that takes more than one request, and each is Yahoo's snapshot of its own
 * moment (core `fetchYahooRanking`). Live rankings refresh every 30 s during the Taiwan session.
 */
export function useRanking(
  kind: MaybeRefOrGetter<RankingKind>,
  market: MaybeRefOrGetter<RankingMarket>,
  count: MaybeRefOrGetter<number>,
) {
  const isDaily = computed(() => INSTITUTIONAL.some((one) => one === toValue(kind)))
  const live = useQuery({
    queryKey: computed(() => ['ranking', toValue(kind), toValue(market), toValue(count)] as const),
    queryFn: ({ queryKey: [, k, m, n], signal }) => fetchYahooRanking(k, m, { count: n }, signal),
    enabled: computed(() => !isDaily.value),
    staleTime: LIVE_POLL_MS,
    refetchInterval: usePollWhileOpen(LIVE_POLL_MS, ['tse']),
  })
  const daily = usePostClose(
    institutionalRanking,
    () => keyOf(toValue(kind), toValue(market), toValue(count)),
    (ranking) => ranking,
    isDaily,
  )
  const shown = computed(() => (isDaily.value ? daily : live))
  return {
    data: computed(() => shown.value.data.value),
    error: computed(() => shown.value.error.value),
    isError: computed(() => shown.value.isError.value),
    isFetching: computed(() => shown.value.isFetching.value),
    dataUpdatedAt: computed(() => shown.value.dataUpdatedAt.value),
    refetch: () => shown.value.refetch(),
  }
}
