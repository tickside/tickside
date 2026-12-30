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

/** One of 選股's conditions: a core feature with its slots filled in (ADR 0027). */
export interface StoredCondition {
  feature: string
  slots: Readonly<Record<string, number>>
  /** Only puts those that meet it first; left out: a stock must meet it. */
  bonus?: boolean | undefined
}

/** What 選股 looks for; every field is validated by the feature (`screen-choice.ts`). */
export interface StoredShape {
  kind: string
  pattern: string | null
  /** The user's own line, left to right in 0–1; coordinates, not a picture. */
  points: readonly (readonly number[])[] | null
  snapped: boolean
  like: {
    id: string
    length: number
    points: readonly (readonly number[])[]
    /** The kind before it, to go back to. */
    from?: string | undefined
  } | null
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
  /**
   * 類股's group list (`concept`, `conglomerate`, `electronics`, or `cmoney` for CMoney's groups);
   * `null` lists the indices.
   */
  sectorKind: string | null
  /** Groups opened from 類股, newest first; validated by the feature against the known names. */
  recentGroups: readonly { kind: string; name: string }[] | null
  /** Order of 類股〔概念〕's ranking; the column is validated by the feature. */
  conceptRankSort: WatchlistSort | null
  /** Order of 類股〔族群〕's ranking (CMoney); the column is validated by the feature. */
  cmoneyRankSort: WatchlistSort | null
  /** 類股〔族群〕's family (`concept`, `industry`, `conglomerate`). */
  cmoneyKind: string | null
  /**
   * Last tabs of the detail page, per kind of instrument (stock, ETF, index, future…). Saved as
   * one field: if two open pages each change a different kind, the later save wins for both.
   */
  detailLayout: Readonly<Record<string, DetailMemory>> | null
  /** Last candle period of the technical chart. */
  chartPeriod: string | null
  /** The technical chart names its patterns without drawing one. */
  patternLinesHidden: boolean
  /** 〔技術〕 as traded, not adjusted for ex-dividends (還原). */
  chartAsTraded: boolean
  /** Period of the market institutional history (`d`, `w`, `m`). */
  institutionalPeriod: string | null
  /**
   * Trading days of 站上均線家數 asked for per exchange (載入更早): filling them takes minutes and
   * stops when the page closes, so the next visit has to know how far to go on.
   */
  breadthDays: Readonly<Record<string, number>> | null
  /** 選股's shape; `null` is a first visit, which gets one to look at. */
  screenShape: StoredShape | null
  /** 選股's conditions; ids and numbers are validated by the feature. `null` as above. */
  screenConditions: readonly StoredCondition[] | null
  screenStrictness: string | null
  /** How far along the shape is to be; `null`: any. */
  screenStage: string | null
  /** The bars the shape is looked for in (`60m`, `d`, `w`). */
  screenPeriod: string | null
  /** Any of these; `null` or none: all. */
  screenIndustries: readonly string[] | null
  screenSort: string | null
  /** 選股's results as a list or as one chart at a time. */
  screenView: string | null
  /** How tall the settings of a condition were pulled (px); `null`: as they come. */
  screenSettingsHeight: number | null
  /** Alert history entries up to this time (epoch ms) have been seen on this device. */
  alertsSeenAt: number | null
  /**
   * The watchlist's offer of US extended-hours prices (the optional Nasdaq permission, ADR 0016)
   * was turned down here; Settings still offers it.
   */
  nasdaqPromptDismissed: boolean
  /** 帳務's page (`positions` or `realized`); validated by the feature. */
  holdingsPage: string | null
  /** 帳務's money amounts are masked on this device (the eye button); work mode masks anyway. */
  amountsHidden: boolean
  /** 已實現's period, as `features/holdings/realized-period.ts` writes it; `null` is this year. */
  realizedPeriod: string | null
  /** View-only ordering of 帳務〔庫存〕; `null` is by market value. Column validated by the feature. */
  positionsSort: WatchlistSort | null
  /** View-only ordering of 帳務〔已實現〕; `null` is the most recent first. */
  realizedSort: WatchlistSort | null
  /** Popup opens today, for the side-panel hint (ADR 0023). */
  popupOpens: { day: string; count: number } | null
  /** Detail-page visits per instrument, most recent last, for the 釘選 hint (ADR 0023). */
  detailVisits: Readonly<Record<string, number>> | null
}

export const DEFAULT_UI_STATE: UiState = {
  activeGroupId: null,
  watchlistSort: null,
  section: null,
  rankingKind: null,
  twMarket: null,
  sectorKind: null,
  recentGroups: null,
  conceptRankSort: null,
  cmoneyRankSort: null,
  cmoneyKind: null,
  detailLayout: null,
  chartPeriod: null,
  patternLinesHidden: false,
  chartAsTraded: false,
  institutionalPeriod: null,
  breadthDays: null,
  screenShape: null,
  screenConditions: null,
  screenStrictness: null,
  screenStage: null,
  screenPeriod: null,
  screenIndustries: null,
  screenSort: null,
  screenView: null,
  screenSettingsHeight: null,
  alertsSeenAt: null,
  nasdaqPromptDismissed: false,
  holdingsPage: null,
  amountsHidden: false,
  realizedPeriod: null,
  positionsSort: null,
  realizedSort: null,
  popupOpens: null,
  detailVisits: null,
}

const KEY = 'ui'
const text = z.optional(z.nullable(z.string()))
const sortSchema = z.optional(
  z.nullable(z.object({ column: z.string(), direction: z.enum(['asc', 'desc']) })),
)
const detailMemory = z.object({
  upper: z.optional(z.string()),
  lower: z.optional(z.string()),
  subs: z.optional(z.record(z.string(), z.string())),
})
const points = z.array(z.array(z.number()))
/** On its own: what a newer version stored in one of 選股's fields must not reset the others. */
const looseText = z.catch(text, null)
// Fields are individually optional so state written by an older version still loads.
const uiSchema = z.object({
  v: z.literal(1),
  activeGroupId: text,
  watchlistSort: sortSchema,
  section: text,
  rankingKind: text,
  twMarket: text,
  sectorKind: text,
  recentGroups: z.optional(z.nullable(z.array(z.object({ kind: z.string(), name: z.string() })))),
  conceptRankSort: sortSchema,
  cmoneyRankSort: sortSchema,
  cmoneyKind: text,
  detailLayout: z.optional(z.nullable(z.record(z.string(), detailMemory))),
  chartPeriod: text,
  patternLinesHidden: z.catch(z.optional(z.boolean()), false),
  chartAsTraded: z.catch(z.optional(z.boolean()), false),
  institutionalPeriod: text,
  breadthDays: z.optional(z.nullable(z.record(z.string(), z.number()))),
  screenShape: z.catch(
    z.optional(
      z.nullable(
        z.object({
          kind: z.string(),
          pattern: z.catch(z.nullable(z.string()), null),
          points: z.catch(z.nullable(points), null),
          snapped: z.catch(z.boolean(), false),
          like: z.catch(
            z.nullable(
              z.object({
                id: z.string(),
                length: z.number(),
                points,
                from: z.optional(z.string()),
              }),
            ),
            null,
          ),
        }),
      ),
    ),
    null,
  ),
  screenConditions: z.catch(
    z.optional(
      z.nullable(
        z.array(
          z.object({
            feature: z.string(),
            slots: z.record(z.string(), z.number()),
            // One that cannot be read is left at 必要, not the end of all of them.
            bonus: z.catch(z.optional(z.boolean()), undefined),
          }),
        ),
      ),
    ),
    null,
  ),
  screenStrictness: looseText,
  screenStage: looseText,
  screenPeriod: looseText,
  screenIndustries: z.catch(z.optional(z.nullable(z.array(z.string()))), null),
  screenSort: looseText,
  screenView: looseText,
  screenSettingsHeight: z.catch(z.optional(z.nullable(z.number())), null),
  alertsSeenAt: z.optional(z.nullable(z.number())),
  nasdaqPromptDismissed: z.optional(z.boolean()),
  holdingsPage: text,
  amountsHidden: z.optional(z.boolean()),
  realizedPeriod: text,
  positionsSort: sortSchema,
  realizedSort: sortSchema,
  popupOpens: z.optional(z.nullable(z.object({ day: z.string(), count: z.number() }))),
  detailVisits: z.optional(z.nullable(z.record(z.string(), z.number()))),
})

export async function loadUiState(): Promise<UiState> {
  const parsed = uiSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { ...DEFAULT_UI_STATE }
  const stored = parsed.data
  // 選股 was one of 排行's kinds before it had a section of its own (1.2.0).
  const screened = stored.rankingKind === 'screen'
  return {
    activeGroupId: stored.activeGroupId ?? null,
    watchlistSort: stored.watchlistSort ?? null,
    section: screened && stored.section === 'rankings' ? 'screen' : (stored.section ?? null),
    rankingKind: screened ? null : (stored.rankingKind ?? null),
    twMarket: stored.twMarket ?? null,
    sectorKind: stored.sectorKind ?? null,
    recentGroups: stored.recentGroups ?? null,
    conceptRankSort: stored.conceptRankSort ?? null,
    cmoneyRankSort: stored.cmoneyRankSort ?? null,
    cmoneyKind: stored.cmoneyKind ?? null,
    detailLayout: stored.detailLayout ?? null,
    chartPeriod: stored.chartPeriod ?? null,
    patternLinesHidden: stored.patternLinesHidden ?? false,
    chartAsTraded: stored.chartAsTraded ?? false,
    institutionalPeriod: stored.institutionalPeriod ?? null,
    breadthDays: stored.breadthDays ?? null,
    screenShape: stored.screenShape ?? null,
    // Without a shape they are from before there were shapes: hardly any stock meets those and
    // looks like the first pattern shown as well, so that first visit starts afresh.
    screenConditions: stored.screenShape ? (stored.screenConditions ?? null) : null,
    screenStrictness: stored.screenStrictness ?? null,
    screenStage: stored.screenStage ?? null,
    screenPeriod: stored.screenPeriod ?? null,
    screenIndustries: stored.screenIndustries ?? null,
    screenSort: stored.screenSort ?? null,
    screenView: stored.screenView ?? null,
    screenSettingsHeight: stored.screenSettingsHeight ?? null,
    alertsSeenAt: stored.alertsSeenAt ?? null,
    nasdaqPromptDismissed: stored.nasdaqPromptDismissed ?? false,
    holdingsPage: stored.holdingsPage ?? null,
    amountsHidden: stored.amountsHidden ?? false,
    realizedPeriod: stored.realizedPeriod ?? null,
    positionsSort: stored.positionsSort ?? null,
    realizedSort: stored.realizedSort ?? null,
    popupOpens: stored.popupOpens ?? null,
    detailVisits: stored.detailVisits ?? null,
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
