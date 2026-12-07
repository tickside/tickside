import { useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  changeOver,
  holderConcentration,
  summarizeInstitutional,
  summarizeMargin,
  type HolderConcentration,
  type InstitutionalSummary,
  type MarginSummary,
} from '@tickside/core/compute/chips'
import { fetchTdccDistribution } from '@tickside/core/data/sources/tdcc/distribution'
import {
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '@tickside/core/data/sources/yahoo/chips'
import type {
  ShareholderDistribution,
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

/** 20-day sums and changes need 20 days plus the one they start from. */
export const CHIP_DAYS = 21
/** Post-close data changes once a day; refetch at this pace while the tab is open. */
const POST_CLOSE_STALE_MS = 30 * 60_000
/** A table older than this is checked again once a newer week could exist. */
const HOLDERS_RECHECK_MS = 12 * 60 * 60_000
const DAY_MS = 86_400_000

export interface InstitutionalView {
  /** Oldest first. */
  days: StockInstitutionalDay[]
  summary: InstitutionalSummary
  /** Latest foreign holding (ratio) and its change over the previous day, both nullable. */
  foreignHolding: number | null
  foreignHoldingChange: number | null
}

export function institutionalView(days: StockInstitutionalDay[]): InstitutionalView | null {
  const summary = summarizeInstitutional(days)
  if (!summary) return null
  const holding = days.map((d) => d.foreignHolding)
  const last = holding.at(-1) ?? null
  const previous = holding.at(-2) ?? null
  return {
    days,
    summary,
    foreignHolding: last,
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

export function useStockInstitutional(id: MaybeRefOrGetter<InstrumentId>) {
  return useQuery({
    queryKey: computed(() => ['chips', 'institutional', toValue(id)] as const),
    queryFn: async ({ signal }) =>
      institutionalView(await fetchYahooInstitutionalHistory(toValue(id), CHIP_DAYS, signal)),
    enabled: computed(() => hasStockChips(toValue(id))),
    staleTime: POST_CLOSE_STALE_MS,
    refetchInterval: POST_CLOSE_STALE_MS,
  })
}

export function useStockMargin(id: MaybeRefOrGetter<InstrumentId>) {
  return useQuery({
    queryKey: computed(() => ['chips', 'margin', toValue(id)] as const),
    queryFn: async ({ signal }) =>
      marginView(await fetchYahooMarginHistory(toValue(id), CHIP_DAYS, signal)),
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

export function useStockHolders(id: MaybeRefOrGetter<InstrumentId>) {
  const client = useQueryClient()
  return useQuery({
    queryKey: computed(() => ['chips', 'holders', parseInstrumentId(toValue(id)).code] as const),
    queryFn: async ({ signal }): Promise<HoldersView | null> => {
      const distribution = await loadHolders(client, parseInstrumentId(toValue(id)).code, signal)
      return distribution && { distribution, concentration: holderConcentration(distribution) }
    },
    enabled: computed(() => hasStockChips(toValue(id))),
    staleTime: HOLDERS_RECHECK_MS,
  })
}
