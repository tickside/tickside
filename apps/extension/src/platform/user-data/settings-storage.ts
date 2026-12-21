import { z } from 'zod/mini'

import { onKeysChanged, readKeys } from '../storage'
import { readFields, writeChangedFields } from './compat'

/** User preferences that follow the account (`chrome.storage.sync`, key `settings`). */
export interface Settings {
  theme: 'system' | 'light' | 'dark'
  /** `red-up` is the Taiwan convention; `green-up` the Western one. */
  trend: 'red-up' | 'green-up'
  /** Watchlist view id (validated by the feature); `null` = not chosen yet. */
  watchlistView: string | null
  /** Columns of the custom view; `null` = the app's default set. Ids are validated by the feature. */
  watchlistColumns: string[] | null
  /** Indicators drawn on the candles (ids validated by the feature); `null` = default set. */
  chartOverlays: string[] | null
  /**
   * Indicator panes under the candles, top to bottom, with their height weights (ids validated
   * by the feature); `null` = the default (volume only).
   */
  chartPanes: ChartPaneSetting[] | null
  /** Height weight of the candle pane against `chartPanes`; `null` = default. */
  chartMainWeight: number | null
  /** Pinned strip (ids validated by domain/pinned); `null` = the default four. */
  pinned: string[] | null
  /**
   * Low-profile mode for the office: price moves lose their red and green (always, overriding
   * `trend`), plus what the `work*` options below choose. The options apply only while it is on.
   */
  workMode: boolean
  /** Work mode hides the watchlist's intraday sparklines (recognisable from across a room). */
  workHideTrend: boolean
  /** Work mode dims text: readable at arm's length, a blur from a few metres. */
  workDim: boolean
  /** Work mode masks 帳務's amounts and share counts until revealed for the session. */
  workMaskAmounts: boolean
  /** Work mode leaves the toolbar badge blank. */
  workHideBadge: boolean
  /** Work mode blurs the whole page while the pointer is not over it. */
  workBlurAway: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  trend: 'red-up',
  watchlistView: null,
  watchlistColumns: null,
  chartOverlays: null,
  chartPanes: null,
  chartMainWeight: null,
  pinned: null,
  workMode: false,
  workHideTrend: true,
  workDim: false,
  workMaskAmounts: true,
  workHideBadge: true,
  workBlurAway: false,
}

export interface ChartPaneSetting {
  id: string
  weight: number
}

const KEY = 'settings'
/** Whether a sync key holds the settings (for the backup). */
export const isSettingsKey = (key: string) => key === KEY

// Read field by field (ADR 0021): a field this version cannot read, such as an enum value or a
// nested field a newer version added, shows its default and stays in storage. Nested objects are
// strict so such a field makes its own field unreadable rather than being dropped.
const settingsSchema = z.object({
  v: z.literal(1),
  theme: z.optional(z.enum(['system', 'light', 'dark'])),
  trend: z.optional(z.enum(['red-up', 'green-up'])),
  watchlistView: z.optional(z.nullable(z.string())),
  watchlistColumns: z.optional(z.nullable(z.array(z.string()))),
  chartOverlays: z.optional(z.nullable(z.array(z.string()))),
  chartPanes: z.optional(
    z.nullable(z.array(z.strictObject({ id: z.string(), weight: z.number().check(z.positive()) }))),
  ),
  chartMainWeight: z.optional(z.nullable(z.number().check(z.positive()))),
  pinned: z.optional(z.nullable(z.array(z.string()))),
  workMode: z.optional(z.boolean()),
  workHideTrend: z.optional(z.boolean()),
  workDim: z.optional(z.boolean()),
  workMaskAmounts: z.optional(z.boolean()),
  workHideBadge: z.optional(z.boolean()),
  workBlurAway: z.optional(z.boolean()),
})

export async function loadSettings(): Promise<Settings> {
  const fields: Partial<Settings> = readFields(
    (await readKeys('sync', [KEY]))[KEY],
    1,
    settingsSchema.shape,
  )
  return { ...DEFAULT_SETTINGS, ...fields }
}

/** Writes only the fields that changed from `previous`, onto what storage holds (ADR 0021). */
export async function saveSettings(next: Settings, previous: Settings): Promise<void> {
  await writeChangedFields(KEY, 1, { ...next }, { ...previous })
}

export function onSettingsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
