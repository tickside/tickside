import { useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  brokerConcentration,
  brokerTotals,
  changeOver,
  holderConcentration,
  summarizeInstitutional,
  summarizeMargin,
  volumesByTaipeiDate,
  type HolderConcentration,
  type InstitutionalSummary,
  type MarginSummary,
} from '@tickside/core/compute/chips'
import { institutionalReading, type InstitutionalReading } from '@tickside/core/compute/readings'
import { CHANGE_CHIP_DAYS } from '@tickside/core/compute/stock-changes'
import { fetchTdccDistribution } from '@tickside/core/data/sources/tdcc/distribution'
import {
  BROKER_HISTORY_MAX_DAYS,
  fetchYahooBrokerTrades,
} from '@tickside/core/data/sources/yahoo/broker-trades'
import { fetchYahooCandles } from '@tickside/core/data/sources/yahoo/chart'
import type { Candle } from '@tickside/core/domain/candle'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '@tickside/core/data/sources/yahoo/chips'
import type {
  BrokerFlow,
  ShareholderDistribution,
  StockBrokerDay,
  StockInstitutionalDay,
  StockMarginDay,
} from '@tickside/core/domain/chips'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import {
  loadHolderSlice,
  saveHolderSlice,
  type HolderSlice,
} from '@/platform/user-data/holders-cache-storage'

import { CANDLE_POLL_MS, candleKeys } from './candles'
import { hasStockChips } from './chips-scope'

/**
 * A Taiwan security's 籌碼 for the detail page's chips tab, as three queries so each section
 * shows as soon as its own source answers: institutional trading and margin balances (Yahoo, one
 * small request each) and the weekly TDCC distribution (a ~2.4 MB whole-market CSV, cached per
 * code in storage). Nothing here runs until the tab mounts.
 *
 * `services/stock-chips` composes the same three for the MCP server; the extension splits them
 * because TanStack Query owns caching here (ADR 0013) and the TDCC download should not hold back
 * the other two.
 */

/** 20-day changes need 20 days plus the one they start from. */
const MARGIN_DAYS = 21
/** Post-close data changes once a day; refetch at this pace while the tab is open. */
const POST_CLOSE_STALE_MS = 30 * 60_000
/** A table older than this is checked again once a newer week could exist. */
const HOLDERS_RECHECK_MS = 12 * 60 * 60_000
const DAY_MS = 86_400_000

export interface InstitutionalView {
  /** Oldest first. */
  days: StockInstitutionalDay[]
  summary: InstitutionalSummary
  /** What the latest days amount to, for the sentence on top. */
  reading: InstitutionalReading
  /**
   * The latest foreign holding (ratio) Yahoo has, the day it describes and its change over the
   * trading day before. Yahoo posts the day's trading first and the holding later (data-sources
   * §11), so the holding can be a day behind `summary.date`; all `null` when no day has it.
   */
  foreignHolding: number | null
  foreignHoldingDate: string | null
  foreignHoldingChange: number | null
}

export function institutionalView(days: StockInstitutionalDay[]): InstitutionalView | null {
  const summary = summarizeInstitutional(days)
  const reading = institutionalReading(days)
  if (!summary || !reading) return null
  const at = days.findLastIndex((d) => d.foreignHolding !== null)
  const last = days[at]?.foreignHolding ?? null
  const previous = at > 0 ? (days[at - 1]?.foreignHolding ?? null) : null
  return {
    days,
    summary,
    reading,
    foreignHolding: last,
    foreignHoldingDate: at >= 0 ? (days[at]?.date ?? null) : null,
    foreignHoldingChange: last !== null && previous !== null ? last - previous : null,
  }
}

export interface MarginView {
  days: StockMarginDay[]
  summary: MarginSummary
  /** One-day changes in lots; `null` with a single day of history. */
  marginChange1: number | null
  shortChange1: number | null
  lendingChange1: number | null
  lendingChange20: number | null
}

export function marginView(days: StockMarginDay[]): MarginView | null {
  const summary = summarizeMargin(days)
  if (!summary) return null
  const lending = days.map((d) => d.lending.balance)
  return {
    days,
    summary,
    marginChange1: changeOver(
      days.map((d) => d.margin.balance),
      1,
    ),
    shortChange1: changeOver(
      days.map((d) => d.short.balance),
      1,
    ),
    lendingChange1: changeOver(lending, 1),
    lendingChange20: changeOver(lending, 20),
  }
}

/**
 * For a few minutes after publishing, Yahoo answers with the new day and the previous one in turn
 * (data-sources §11, observed 2026-12-09). A refetch keeps what is shown unless its answer is at
 * least as recent, so the shown day never goes back; a same-day answer replaces it, because Yahoo
 * revises a day's foreign holding in the evening.
 */
export function noOlderThan<T>(
  next: T | null,
  shown: T | null | undefined,
  dateOf: (view: T) => string,
): T | null {
  if (shown === null || shown === undefined) return next
  return next === null || dateOf(next) < dateOf(shown) ? shown : next
}

/** The day the trading describes, then the day of the foreign holding (which lags behind). */
export const institutionalDate = (view: InstitutionalView) =>
  `${view.summary.date}|${view.foreignHoldingDate ?? ''}`
const marginDate = (view: MarginView) => view.summary.date
const brokersDate = (view: BrokersView) => view.days.at(-1)?.date ?? ''

export function useStockInstitutional(id: MaybeRefOrGetter<InstrumentId>) {
  const client = useQueryClient()
  return useQuery({
    queryKey: computed(() => ['chips', 'institutional', toValue(id)] as const),
    queryFn: async ({ queryKey, signal }) =>
      noOlderThan(
        institutionalView(
          await fetchYahooInstitutionalHistory(toValue(id), CHANGE_CHIP_DAYS, signal),
        ),
        client.getQueryData<InstitutionalView | null>(queryKey),
        institutionalDate,
      ),
    enabled: computed(() => hasStockChips(toValue(id))),
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

export function useStockMargin(id: MaybeRefOrGetter<InstrumentId>) {
  const client = useQueryClient()
  return useQuery({
    queryKey: computed(() => ['chips', 'margin', toValue(id)] as const),
    queryFn: async ({ queryKey, signal }) =>
      noOlderThan(
        marginView(await fetchYahooMarginHistory(toValue(id), MARGIN_DAYS, signal)),
        client.getQueryData<MarginView | null>(queryKey),
        marginDate,
      ),
    enabled: computed(() => hasStockChips(toValue(id))),
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/**
 * Whether a stored slice can be shown without downloading the table again. TDCC publishes one week
 * at a time, dated the week's last trading day; the next week is dated at least six days later
 * (a holiday can move either to a Thursday) and comes out after that date. Until then nothing newer
 * can exist. After it, the table is checked again at most every 12 hours.
 */
export function holderSliceFresh(slice: HolderSlice, now: Date): boolean {
  if (now.getTime() - slice.fetchedAt < HOLDERS_RECHECK_MS) return true
  return taipeiDate(now) < shiftDate(slice.distribution.date, 6)
}

const TDCC_TABLE_KEY = ['tdcc-distribution'] as const

/**
 * The latest week for one code: the stored slice while it is fresh, otherwise the whole table
 * (kept in memory for the page's session, so browsing several stocks downloads it once). When the
 * download fails, an older stored week is better than nothing: its date is on screen.
 */
export async function loadHolders(
  client: QueryClient,
  code: string,
  signal: AbortSignal,
  now = new Date(),
): Promise<ShareholderDistribution | null> {
  const stored = await loadHolderSlice(code)
  if (stored && holderSliceFresh(stored, now)) return stored.distribution
  try {
    const table = await client.fetchQuery({
      queryKey: TDCC_TABLE_KEY,
      queryFn: ({ signal: tableSignal }) => fetchTdccDistribution(tableSignal),
      staleTime: HOLDERS_RECHECK_MS,
      gcTime: 30 * 60_000,
    })
    signal.throwIfAborted()
    const distribution = table.get(code) ?? null
    const fetchedAt = client.getQueryState(TDCC_TABLE_KEY)?.dataUpdatedAt || now.getTime()
    if (distribution) await saveHolderSlice(code, { distribution, fetchedAt })
    return distribution
  } catch (error) {
    if (stored && !signal.aborted) return stored.distribution
    throw error
  }
}

export interface HoldersView {
  distribution: ShareholderDistribution
  concentration: HolderConcentration
}

/** The latest week's query, by code; the full-distribution history reuses its week. */
export const holdersKey = (code: string) => ['chips', 'holders', code] as const

export function useStockHolders(id: MaybeRefOrGetter<InstrumentId>) {
  const client = useQueryClient()
  return useQuery({
    queryKey: computed(() => holdersKey(parseInstrumentId(toValue(id)).code)),
    queryFn: async ({ signal }): Promise<HoldersView | null> => {
      const distribution = await loadHolders(client, parseInstrumentId(toValue(id)).code, signal)
      return distribution && { distribution, concentration: holderConcentration(distribution) }
    },
    enabled: computed(() => hasStockChips(toValue(id))),
    staleTime: HOLDERS_RECHECK_MS,
  })
}

/** The windows the 主力 section reports: the latest day, then 5, 20 and all 30 days fetched. */
export const BROKER_PERIODS = [1, 5, 20, 30] as const
export type BrokerPeriod = (typeof BROKER_PERIODS)[number]

export interface BrokersView {
  /** Oldest first, up to 30 trading days. */
  days: StockBrokerDay[]
  /** Σ of each day's top-15 net (lots) over the last 1, 5, 20 days; `null` with fewer days. */
  net: Record<1 | 5 | 20, number | null>
  /** `brokerConcentration` over 1, 5, 20 days; `null` without the days or their volumes. */
  concentration: Record<1 | 5 | 20, number | null>
  /** The daily volumes could not be fetched, so every concentration is missing. */
  volumeMissing: boolean
}

/** Daily volume (lots) by Taipei trading date; `null` when there are no bars to divide by. */
export function volumeByDate(bars: readonly Candle[]): Map<string, number> | null {
  return bars.length === 0 ? null : volumesByTaipeiDate(bars)
}

export function brokersView(
  days: StockBrokerDay[],
  volumes: ReadonlyMap<string, number> | null,
): BrokersView | null {
  if (days.length === 0) return null
  const net = (n: number) =>
    days.length < n ? null : days.slice(-n).reduce((sum, day) => sum + day.net, 0)
  const concentration = (n: number) => (volumes ? brokerConcentration(days, volumes, n) : null)
  return {
    days,
    net: { 1: net(1), 5: net(5), 20: net(20) },
    concentration: { 1: concentration(1), 5: concentration(5), 20: concentration(20) },
    volumeMissing: volumes === null,
  }
}

export interface BrokerRow {
  name: string
  /** Lots; for one day the branch's own buy and sell, otherwise not known. */
  buy: number | null
  sell: number | null
  net: number
  /** Days the branch ranked in the top 15 either way, of `period`. */
  days: number
}

const oneDayRow = (flow: BrokerFlow): BrokerRow => ({ ...flow, days: 1 })

/**
 * The branches with the largest net buying and selling over the last `period` days. For one day
 * these are Yahoo's top 15 each way, exact; over more days they are `brokerTotals`, which only
 * sees the days a branch ranked: an approximation, neither a lower nor an upper bound.
 */
export function brokerRanking(
  days: readonly StockBrokerDay[],
  period: BrokerPeriod,
): { buyers: BrokerRow[]; sellers: BrokerRow[]; span: number } {
  const span = Math.min(period, days.length)
  if (period === 1) {
    const last = days.at(-1)
    return {
      buyers: (last?.topBuyers ?? []).filter((f) => f.net > 0).map(oneDayRow),
      sellers: (last?.topSellers ?? []).filter((f) => f.net < 0).map(oneDayRow),
      span,
    }
  }
  const totals = brokerTotals(days.slice(-span)).map((t): BrokerRow => ({
    ...t,
    buy: null,
    sell: null,
  }))
  return {
    buyers: totals.filter((t) => t.net > 0),
    sellers: totals.filter((t) => t.net < 0).toReversed(),
    span,
  }
}

/**
 * Yahoo 主力進出 for the last 30 trading days (one request), with the daily volumes the
 * concentration divides by. The volumes come from the daily bars the 技術 tab caches under the same
 * key, so a recently opened chart costs nothing; a failure there only blanks the concentration.
 */
export function useStockBrokers(id: MaybeRefOrGetter<InstrumentId>) {
  const client = useQueryClient()
  return useQuery({
    queryKey: computed(() => ['chips', 'brokers', toValue(id)] as const),
    queryFn: async ({ queryKey, signal }) => {
      const instrument = toValue(id)
      const [days, volumes] = await Promise.all([
        fetchYahooBrokerTrades(instrument, BROKER_HISTORY_MAX_DAYS, signal),
        client
          .fetchQuery({
            queryKey: candleKeys.list('d', [instrument]),
            queryFn: ({ signal: barsSignal }) => fetchYahooCandles([instrument], 'd', barsSignal),
            // A bar fetched mid-session lacks the close: reuse only a fresh one.
            staleTime: CANDLE_POLL_MS,
          })
          .then(
            (bars) => volumeByDate(bars[instrument] ?? []),
            () => null,
          ),
      ])
      return noOlderThan(
        brokersView(days, volumes),
        client.getQueryData<BrokersView | null>(queryKey),
        brokersDate,
      )
    },
    enabled: computed(() => hasStockChips(toValue(id))),
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}
