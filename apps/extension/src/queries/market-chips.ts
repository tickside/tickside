import { useQueries, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  optionsBias,
  summarizeFuturesInstitutional,
  type FuturesInstitutionalSummary,
  type OptionsGroupBias,
} from '@tickside/core/compute/derivatives'
import type { ExpirySummary } from '@tickside/core/compute/options'
import { futuresReading, type FuturesReading } from '@tickside/core/compute/readings'
import {
  fetchTaifexFuturesInstitutionalHistory,
  fetchTaifexOptionsInstitutionalHistory,
  PUT_CALL_HISTORY_FROM,
} from '@tickside/core/data/sources/taifex/downloads'
import type {
  Flow,
  FuturesInstitutional,
  InstitutionalTotals,
  PutCallRatio,
} from '@tickside/core/domain/chips'
import { taipeiDate } from '@tickside/core/domain/market'
import type { OptionsInstitutional } from '@tickside/core/domain/options'
import {
  fetchOptionsStructure,
  fetchPutCallHistory,
  type OptionsStructure,
} from '@tickside/core/services/derivatives'
import {
  fetchLatestInstitutionalTotals,
  isFinalReport,
  type ListingMarket,
} from '@tickside/core/services/institutional-totals'

import { saveReport } from '@/platform/user-data/institutional-reports-storage'

import { reportKey } from './institutional-history'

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
    dealer: totals.dealer,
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
  const client = useQueryClient()
  return useQuery({
    queryKey: computed(() => ['market-chips', 'institutional', toValue(market)] as const),
    queryFn: async ({ signal }) => {
      // Before today's totals are out this shows the previous trading day's, labelled by date.
      const totals = await fetchLatestInstitutionalTotals(toValue(market), { signal })
      // The daily history starts at this day: hand it the report instead of asking again, and
      // keep it like the history would once it is final (an earlier day's, during the session).
      if (totals) {
        client.setQueryData(reportKey(toValue(market), 'd', totals.date), totals)
        if (isFinalReport(totals)) await saveReport(toValue(market), 'd', totals.date, totals)
      }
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
  /** What foreign investors' position amounts to, for the sentence on top. */
  reading: FuturesReading
  /** Each group's net open interest (contracts) over the window, oldest first. */
  series: NetOpenInterestPoint[]
}

/** `history` oldest first, as the source returns it. */
export function futuresPositioningView(
  history: readonly FuturesInstitutional[],
): FuturesPositioningView | null {
  const summary = summarizeFuturesInstitutional(history)
  const reading = futuresReading(history)
  const latest = history.at(-1)
  if (!summary || !reading || !latest) return null
  return {
    latest,
    summary,
    reading,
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

/** The post-close refetch for the newest page; older pages can no longer change. */
const newestOnly = (newest: boolean): number | false => (newest ? POST_CLOSE_STALE_MS : false)

/** Calendar days per full page of put/call history: two TAIFEX requests (30 days each). */
export const PUT_CALL_PAGE_DAYS = 60

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)

export interface PutCallPage {
  /** First and last calendar day asked for, both included. */
  from: string
  to: string
  /** The newest page, which runs to today and still grows. */
  live: boolean
}

/**
 * `count` pages of put/call history, newest first. Full pages are fixed 60-day blocks counted
 * from TAIFEX's first day, so an older page keeps its key (and its cache) when the date changes;
 * only the newest page, from the last block boundary to today, moves. That page can be a single
 * day just after a boundary, so a first view asks for two pages.
 */
export function putCallPages(today: string, count: number): PutCallPage[] {
  const offset = daysBetween(PUT_CALL_HISTORY_FROM, today)
  if (offset < 0 || count < 1) return []
  let from = shiftDate(
    PUT_CALL_HISTORY_FROM,
    Math.floor(offset / PUT_CALL_PAGE_DAYS) * PUT_CALL_PAGE_DAYS,
  )
  const pages: PutCallPage[] = [{ from, to: today, live: true }]
  while (pages.length < count && from > PUT_CALL_HISTORY_FROM) {
    const to = shiftDate(from, -1)
    from = shiftDate(from, -PUT_CALL_PAGE_DAYS)
    pages.push({ from, to, live: false })
  }
  return pages
}

/**
 * Pages the put/call section asks for at first: the newest alone once it holds a month (one or
 * two requests), else the full page before it too, so the first view is always 30 to 90 days.
 */
export function firstPutCallPages(today: string): number {
  const [newest] = putCallPages(today, 1)
  return newest && daysBetween(newest.from, newest.to) + 1 >= 30 ? 1 : 2
}

/**
 * A page's query key. The newest page is keyed apart (`live`): when the date crosses a block
 * boundary it becomes an older page with a new key, fetched once more in full, so its last day
 * is never left out.
 */
export const putCallPageKey = (page: PutCallPage) =>
  ['market-chips', 'put-call-history', page.from, page.live ? 'live' : page.to] as const

/**
 * The loaded pages (newest first, `undefined` while loading) as one run of days, oldest first,
 * stopping at the first page that has not arrived: a chart never spans a gap.
 */
export function joinPutCallPages(
  pages: readonly (readonly PutCallRatio[] | undefined)[],
): PutCallRatio[] {
  const loaded: (readonly PutCallRatio[])[] = []
  for (const page of pages) {
    if (!page) break
    loaded.push(page)
  }
  return loaded.toReversed().flat()
}

export interface PutCallHistoryView {
  /** Oldest first, contiguous. */
  days: PutCallRatio[]
  view: PutCallView | null
  /** Pages still on their way (0 when none). */
  remaining: number
  /** The first page that failed and has nothing to show; a newer page that failed to refresh
   * but still holds its days does not count. */
  error: unknown
  atStart: boolean
  start: string
}

/**
 * TXO put/call ratios from TAIFEX's download page (dlPcRatioDown): the first view
 * (`firstPutCallPages`) plus `more` older 60-day pages (`putCallPages`). It has the day's ratios
 * by 16:30, while the OpenAPI is still a day behind.
 */
export function usePutCallHistory(more: MaybeRefOrGetter<number>) {
  // The date moves on at midnight while a side panel stays open.
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const today = computed(() => taipeiDate(now.value))
  const list = computed(() =>
    putCallPages(today.value, firstPutCallPages(today.value) + toValue(more)),
  )
  const results = useQueries({
    queries: computed(() =>
      list.value.map((page) => ({
        queryKey: putCallPageKey(page),
        // The live page reads up to the current day each time it refetches.
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const to = page.live ? today.value : page.to
          const days = daysBetween(page.from, to) + 1
          return (await fetchPutCallHistory({ to, days, signal })).days
        },
        // Only the newest page can still change.
        staleTime: page.live ? POST_CLOSE_STALE_MS : Infinity,
        refetchInterval: newestOnly(page.live),
        gcTime: 30 * 60_000,
      })),
    ),
  })
  const refetchFailed = () => {
    for (const result of results.value) if (result.isError) void result.refetch()
  }
  const history = computed<PutCallHistoryView>(() => {
    const days = joinPutCallPages(results.value.map((r) => r.data))
    const oldest = list.value.at(-1)
    return {
      days,
      view: putCallView(days),
      remaining: results.value.filter((r) => r.data === undefined && !r.isError).length,
      error: results.value.find((r) => r.isError && r.data === undefined)?.error ?? null,
      atStart: oldest !== undefined && oldest.from <= PUT_CALL_HISTORY_FROM,
      start: PUT_CALL_HISTORY_FROM,
    }
  })
  return { history, refetchFailed }
}
