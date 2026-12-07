import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  optionsBias,
  summarizeFuturesInstitutional,
  type FuturesInstitutionalSummary,
  type OptionsGroupBias,
} from '@tickside/core/compute/derivatives'
import type { ExpirySummary } from '@tickside/core/compute/options'
import {
  fetchTaifexFuturesInstitutionalHistory,
  fetchTaifexOptionsInstitutionalHistory,
} from '@tickside/core/data/sources/taifex/downloads'
import { fetchTaifexPutCallRatio } from '@tickside/core/data/sources/taifex/put-call-ratio'
import type {
  Flow,
  FuturesInstitutional,
  InstitutionalTotals,
  PutCallRatio,
} from '@tickside/core/domain/chips'
import { taipeiDate } from '@tickside/core/domain/market'
import type { OptionsInstitutional } from '@tickside/core/domain/options'
import { fetchOptionsStructure, type OptionsStructure } from '@tickside/core/services/derivatives'
import {
  fetchLatestInstitutionalTotals,
  type ListingMarket,
} from '@tickside/core/services/institutional-totals'

/**
 * The market's post-close positioning for the chips tab of TAIEX, its futures and the TPEx index:
 * TWSE's and TPEx's institutional totals (NT$), TAIFEX's institutional TX and TXO positions with a
 * year of history (contracts, premiums) and the TXO open-interest structure. Each is its own query
 * so one slow exchange does not hold back the others, and each starts only when its sub-tab
 * mounts; live quotes are not fetched here (the page already polls them).
 * `services/market-overview` and `services/derivatives` compose the same parts for the MCP server;
 * the extension calls the sources directly so every section keeps its own cache and its error
 * keeps the source's `SourceError` for `describeFailure`.
 */

const POST_CLOSE_STALE_MS = 30 * 60_000
const DAY_MS = 86_400_000
const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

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

export type { ListingMarket }

export function useMarketInstitutional(market: MaybeRefOrGetter<ListingMarket>) {
  return useQuery({
    queryKey: computed(() => ['market-chips', 'institutional', toValue(market)] as const),
    queryFn: async ({ signal }) => {
      // Before today's totals are out this shows the previous trading day's, labelled by date.
      const totals = await fetchLatestInstitutionalTotals(toValue(market), { signal })
      return totals && institutionalGroups(totals)
    },
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

/** Calendar days of history behind the percentile and the year chart. */
export const POSITIONING_WINDOW_DAYS = 365

export interface NetOpenInterestPoint {
  date: string
  foreign: number
  trust: number
  dealer: number
}

export interface FuturesPositioningView {
  /** The latest day's positions, as TAIFEX lists them. */
  latest: FuturesInstitutional
  summary: FuturesInstitutionalSummary
  /** Each group's net open interest (contracts) over the window, oldest first. */
  series: NetOpenInterestPoint[]
}

/** `history` oldest first, as the source returns it. */
export function futuresPositioningView(
  history: readonly FuturesInstitutional[],
): FuturesPositioningView | null {
  const summary = summarizeFuturesInstitutional(history)
  const latest = history.at(-1)
  if (!summary || !latest) return null
  return {
    latest,
    summary,
    series: history.map((day) => ({
      date: day.date,
      foreign: day.foreign.openNet,
      trust: day.trust.openNet,
      dealer: day.dealer.openNet,
    })),
  }
}

/**
 * Institutional TX futures positions for the last year from TAIFEX's download page (one request,
 * about 750 rows). It posts the day's open interest around 14:45 (observed once), earlier than
 * the OpenAPI, so the table and the history always describe the same day.
 */
export function useFuturesPositioning() {
  return useQuery({
    queryKey: ['market-chips', 'futures-positioning'] as const,
    queryFn: async ({ signal }) => {
      const to = taipeiDate(new Date())
      const history = await fetchTaifexFuturesInstitutionalHistory(
        'TXF',
        shiftDate(to, -POSITIONING_WINDOW_DAYS),
        to,
        signal,
      )
      return futuresPositioningView(history)
    },
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

export type OptionsBiasDay = Record<'foreign' | 'trust' | 'dealer', OptionsGroupBias> & {
  date: string
}

export interface OptionsPositioningView {
  latest: OptionsBiasDay
  /** Newest first, up to `OPTIONS_DAYS`. */
  days: OptionsBiasDay[]
}

export const OPTIONS_DAYS = 20

/** `history` oldest first. */
export function optionsPositioningView(
  history: readonly OptionsInstitutional[],
): OptionsPositioningView | null {
  const days = history.slice(-OPTIONS_DAYS).map(optionsBias).toReversed()
  const latest = days[0]
  return latest ? { latest, days } : null
}

/** Institutional TXO calls and puts for about the last 20 trading days (one small request). */
export function useOptionsPositioning() {
  return useQuery({
    queryKey: ['market-chips', 'options-positioning'] as const,
    queryFn: async ({ signal }) => {
      const to = taipeiDate(new Date())
      // 20 trading days fit in 54 calendar days, Lunar New Year included.
      const history = await fetchTaifexOptionsInstitutionalHistory(
        shiftDate(to, -OPTIONS_DAYS * 2 - 14),
        to,
        signal,
      )
      return optionsPositioningView(history)
    },
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

/** A day's report changes once, after the close; each lookup downloads about 600 KB. */
const STRUCTURE_STALE_MS = 60 * 60_000

/**
 * TXO open interest by expiry (max pain, walls, put/call) for the latest day TAIFEX has. Only the
 * summary is kept; the ~600 KB report is parsed and dropped inside the query function.
 */
export function useOptionsStructure() {
  return useQuery({
    queryKey: ['market-chips', 'options-structure'] as const,
    queryFn: ({ signal }) => fetchOptionsStructure({ signal }),
    select: (structure) => structure && openExpiries(structure, taipeiDate(new Date())),
    staleTime: STRUCTURE_STALE_MS,
    refetchInterval: STRUCTURE_STALE_MS,
  })
}

/**
 * The expiries still trading today. Between a settlement and TAIFEX's next report (Wednesday
 * after the close, say), the latest report still lists the series that just settled.
 */
export function openExpiries(structure: OptionsStructure, today: string): OptionsStructure {
  return { ...structure, expiries: structure.expiries.filter((e) => e.expiryDate > today) }
}

export interface ExpiryLabel {
  /** Last trading day, `12/9`. */
  date: string
  /** `週三` (W), `週五` (F) or `月` for monthly contracts. */
  kind: string
}

/** How an expiry reads in a row: TAIFEX's code suffix says which weekly series it is. */
export function expiryLabel(expiry: Pick<ExpirySummary, 'expiry' | 'expiryDate'>): ExpiryLabel {
  const date = `${Number(expiry.expiryDate.slice(5, 7))}/${Number(expiry.expiryDate.slice(8, 10))}`
  const suffix = /^\d{6}([WF])\d$/.exec(expiry.expiry)?.[1]
  return { date, kind: suffix === 'W' ? '週三' : suffix === 'F' ? '週五' : '月' }
}

export function usePutCallRatio() {
  return useQuery({
    queryKey: ['market-chips', 'put-call'] as const,
    queryFn: async ({ signal }) => putCallView(await fetchTaifexPutCallRatio(signal)),
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}
