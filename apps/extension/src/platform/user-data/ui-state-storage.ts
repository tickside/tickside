import { z } from 'zod/mini'

import { readKeys, writeKeys } from '../storage'

/**
 * The detail page's last tabs for one kind of instrument (ADR 0017). Ids are validated by the
 * feature (`features/instrument-detail/layout.ts`); an unknown one falls back to the default.
 */
export interface DetailMemory {
  upper?: string
  lower?: string
  /** Last sub-tab per upper tab. */
  subs?: Readonly<Record<string, string>>
}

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
  /**
   * Last tabs of the detail page, per kind of instrument (stock, ETF, index, future…). Saved as
   * one field: if two open pages each change a different kind, the later save wins for both.
   */
  detailLayout: Readonly<Record<string, DetailMemory>> | null
  /** Last candle period of the technical chart. */
  chartPeriod: string | null
  /** Last sub-tab of a stock's 籌碼 tab (法人, 資券, 集保, 主力). */
  stockChipsTab: string | null
  /** Last sub-tab of the market's 籌碼 tab (現貨, 期貨, 選擇權). */
  marketChipsTab: string | null
  /** Period of the market institutional history (`d`, `w`, `m`). */
  institutionalPeriod: string | null
  /** Alert history entries up to this time (epoch ms) have been seen on this device. */
  alertsSeenAt: number | null
  /**
   * The watchlist's offer of US extended-hours prices (the optional Nasdaq permission, ADR 0016)
   * was turned down here; Settings still offers it.
   */
  nasdaqPromptDismissed: boolean
}

export const DEFAULT_UI_STATE: UiState = {
  activeGroupId: null,
  watchlistSort: null,
  section: null,
  rankingKind: null,
  twMarket: null,
  detailTab: null,
  detailLayout: null,
  chartPeriod: null,
  stockChipsTab: null,
  marketChipsTab: null,
  institutionalPeriod: null,
  alertsSeenAt: null,
  nasdaqPromptDismissed: false,
}

const KEY = 'ui'
const text = z.optional(z.nullable(z.string()))
const detailMemory = z.object({
  upper: z.optional(z.string()),
  lower: z.optional(z.string()),
  subs: z.optional(z.record(z.string(), z.string())),
})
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
  detailLayout: z.optional(z.nullable(z.record(z.string(), detailMemory))),
  chartPeriod: text,
  stockChipsTab: text,
  marketChipsTab: text,
  institutionalPeriod: text,
  alertsSeenAt: z.optional(z.nullable(z.number())),
  nasdaqPromptDismissed: z.optional(z.boolean()),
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
    detailLayout: stored.detailLayout ?? null,
    chartPeriod: stored.chartPeriod ?? null,
    stockChipsTab: stored.stockChipsTab ?? null,
    marketChipsTab: stored.marketChipsTab ?? null,
    institutionalPeriod: stored.institutionalPeriod ?? null,
    alertsSeenAt: stored.alertsSeenAt ?? null,
    nasdaqPromptDismissed: stored.nasdaqPromptDismissed ?? false,
  }
}

/**
 * Writes the fields this page changed since `previous` over what is stored now, so a field another
 * open page changed meanwhile (the popup's 不再提示 while the side panel is open) is not written
 * back with this page's stale copy. Pages do not follow each other's UI state live: each keeps
 * its own group, section and tab.
 */
export async function saveUiState(state: UiState, previous?: UiState): Promise<void> {
  let next = state
  if (previous) {
    const before = new Map<string, unknown>(Object.entries(previous))
    const changed = Object.fromEntries(
      Object.entries(state).filter(([key, value]) => before.get(key) !== value),
    )
    next = { ...(await loadUiState()), ...changed }
  }
  await writeKeys('local', { [KEY]: { v: 1, ...next } })
}
