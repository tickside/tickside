import { z } from 'zod/mini'

import { onKeysChanged, readKeys, writeKeys } from '../storage'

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
}

export interface ChartPaneSetting {
  id: string
  weight: number
}

const KEY = 'settings'

// Fields are individually optional so a value written by a newer version still loads.
const settingsSchema = z.object({
  v: z.literal(1),
  theme: z.optional(z.enum(['system', 'light', 'dark'])),
  trend: z.optional(z.enum(['red-up', 'green-up'])),
  watchlistView: z.optional(z.nullable(z.string())),
  watchlistColumns: z.optional(z.nullable(z.array(z.string()))),
  chartOverlays: z.optional(z.nullable(z.array(z.string()))),
  /** Before 2026-12-04 there was a single pane; read only to migrate it. */
  chartPane: z.optional(z.nullable(z.string())),
  chartPanes: z.optional(
    z.nullable(z.array(z.object({ id: z.string(), weight: z.number().check(z.positive()) }))),
  ),
  chartMainWeight: z.optional(z.nullable(z.number().check(z.positive()))),
  pinned: z.optional(z.nullable(z.array(z.string()))),
})

export async function loadSettings(): Promise<Settings> {
  const parsed = settingsSchema.safeParse((await readKeys('sync', [KEY]))[KEY])
  if (!parsed.success) return { ...DEFAULT_SETTINGS }
  return {
    theme: parsed.data.theme ?? DEFAULT_SETTINGS.theme,
    trend: parsed.data.trend ?? DEFAULT_SETTINGS.trend,
    watchlistView: parsed.data.watchlistView ?? null,
    watchlistColumns: parsed.data.watchlistColumns ?? null,
    chartOverlays: parsed.data.chartOverlays ?? null,
    chartPanes: parsed.data.chartPanes ?? legacyPanes(parsed.data.chartPane ?? null),
    chartMainWeight: parsed.data.chartMainWeight ?? null,
    pinned: parsed.data.pinned ?? null,
  }
}

/** The old single sub-chart becomes volume plus that indicator, as it was drawn. */
function legacyPanes(pane: string | null): ChartPaneSetting[] | null {
  return pane === null
    ? null
    : [
        { id: 'volume', weight: 1 },
        { id: pane, weight: 1 },
      ]
}

export async function saveSettings(settings: Settings): Promise<void> {
  await writeKeys('sync', { [KEY]: { v: 1, ...settings } })
}

export function onSettingsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
