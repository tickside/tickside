import { useQuery } from '@tanstack/vue-query'
import { fetchTaifexInstitutionalFutures } from '@tickside/core/data/sources/taifex/institutional-futures'
import { fetchTaifexPutCallRatio } from '@tickside/core/data/sources/taifex/put-call-ratio'
import { fetchTwseInstitutionalTotals } from '@tickside/core/data/sources/twse/institutional-totals'
import type { Flow, InstitutionalTotals, PutCallRatio } from '@tickside/core/domain/chips'
import { TX_CONTRACT } from '@tickside/core/services/market-overview'

/**
 * The market's post-close positioning for the TAIEX and TAIEX-futures chips tab: TWSE's
 * institutional totals (NT$), TAIFEX's institutional TX positions (contracts) and the options
 * put/call ratios. Each is one small request from its own source, queried separately so one slow
 * exchange does not hold back the others; live quotes are not fetched here (the page already
 * polls them). `services/market-overview` composes the same parts for the MCP server.
 */

const POST_CLOSE_STALE_MS = 30 * 60_000

const addFlows = (a: Flow, b: Flow): Flow => ({
  buy: a.buy + b.buy,
  sell: a.sell + b.sell,
  net: a.net + b.net,
})

export interface InstitutionalGroups {
  date: string
  /** 外資及陸資（不含外資自營商）. */
  foreign: Flow
  trust: Flow
  /**
   * 自營商: own trading plus hedging. 外資自營商 is already inside these two rows (TWSE's note)
   * and outside the total, so it is not added anywhere.
   */
  dealer: Flow
  total: Flow
}

/** BFI82U's rows folded into the three groups people quote; the groups sum to `total`. */
export function institutionalGroups(totals: InstitutionalTotals): InstitutionalGroups {
  return {
    date: totals.date,
    foreign: totals.foreign,
    trust: totals.trust,
    dealer: addFlows(totals.dealerSelf, totals.dealerHedge),
    total: totals.total,
  }
}

export interface PutCallView {
  latest: PutCallRatio
  /** The trading day before `latest`, for the change. */
  previous: PutCallRatio | null
}

/** `ratios` oldest first, as the source returns them. */
export function putCallView(ratios: readonly PutCallRatio[]): PutCallView | null {
  const latest = ratios.at(-1)
  return latest ? { latest, previous: ratios.at(-2) ?? null } : null
}

export function useMarketInstitutional() {
  return useQuery({
    queryKey: ['market-chips', 'institutional'] as const,
    queryFn: async ({ signal }) => {
      const totals = await fetchTwseInstitutionalTotals(undefined, signal)
      return totals && institutionalGroups(totals)
    },
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

export function useFuturesInstitutional() {
  return useQuery({
    queryKey: ['market-chips', 'futures'] as const,
    queryFn: async ({ signal }) =>
      (await fetchTaifexInstitutionalFutures(signal))[TX_CONTRACT] ?? null,
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

export function usePutCallRatio() {
  return useQuery({
    queryKey: ['market-chips', 'put-call'] as const,
    queryFn: async ({ signal }) => putCallView(await fetchTaifexPutCallRatio(signal)),
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}
