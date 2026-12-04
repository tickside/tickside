import { z } from 'zod/mini'

import { readKeys, writeKeys } from '../storage'

export interface WatchlistSort {
  /** Column id; validated by the feature (an unknown id means "not sorted"). */
  column: string
  direction: 'asc' | 'desc'
}

/**
 * Per-device UI state (`chrome.storage.local`, key `ui`): not worth syncing across machines.
 * String fields are validated by the features that own them; unknown values fall back there.
 */
export interface UiState {
  activeGroupId: string | null
  /** View-only ordering of the watchlist; `null` keeps the user's own order. */
  watchlistSort: WatchlistSort | null
  /** Bottom-bar section (ADR 0008). */
  section: string | null
  rankingKind: string | null
  /** `tse` or `otc`, shared by rankings and sectors. */
  twMarket: string | null
  /** Last tab of the detail page (falls back when an instrument lacks it). */
  detailTab: string | null
  /** Last candle period of the technical chart. */
  chartPeriod: string | null
  /** Alert history entries up to this time (epoch ms) have been seen on this device. */
  alertsSeenAt: number | null
}

export const DEFAULT_UI_STATE: UiState = {
  activeGroupId: null,
  watchlistSort: null,
  section: null,
  rankingKind: null,
  twMarket: null,
  detailTab: null,
  chartPeriod: null,
  alertsSeenAt: null,
}

const KEY = 'ui'
const text = z.optional(z.nullable(z.string()))
// Fields are individually optional so state written by an older version still loads.
const uiSchema = z.object({
  v: z.literal(1),
  activeGroupId: text,
  watchlistSort: z.optional(
    z.nullable(z.object({ column: z.string(), direction: z.enum(['asc', 'desc']) })),
  ),
  section: text,
  rankingKind: text,
  twMarket: text,
  detailTab: text,
  chartPeriod: text,
  alertsSeenAt: z.optional(z.nullable(z.number())),
})

export async function loadUiState(): Promise<UiState> {
  const parsed = uiSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { ...DEFAULT_UI_STATE }
  const stored = parsed.data
  return {
    activeGroupId: stored.activeGroupId ?? null,
    watchlistSort: stored.watchlistSort ?? null,
    section: stored.section ?? null,
    rankingKind: stored.rankingKind ?? null,
    twMarket: stored.twMarket ?? null,
    detailTab: stored.detailTab ?? null,
    chartPeriod: stored.chartPeriod ?? null,
    alertsSeenAt: stored.alertsSeenAt ?? null,
  }
}

export async function saveUiState(state: UiState): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...state } })
}
