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
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  trend: 'red-up',
  watchlistView: null,
  watchlistColumns: null,
}

const KEY = 'settings'

// Fields are individually optional so a value written by a newer version still loads.
const settingsSchema = z.object({
  v: z.literal(1),
  theme: z.optional(z.enum(['system', 'light', 'dark'])),
  trend: z.optional(z.enum(['red-up', 'green-up'])),
  watchlistView: z.optional(z.nullable(z.string())),
  watchlistColumns: z.optional(z.nullable(z.array(z.string()))),
})

export async function loadSettings(): Promise<Settings> {
  const parsed = settingsSchema.safeParse((await readKeys('sync', [KEY]))[KEY])
  if (!parsed.success) return { ...DEFAULT_SETTINGS }
  return {
    theme: parsed.data.theme ?? DEFAULT_SETTINGS.theme,
    trend: parsed.data.trend ?? DEFAULT_SETTINGS.trend,
    watchlistView: parsed.data.watchlistView ?? null,
    watchlistColumns: parsed.data.watchlistColumns ?? null,
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  await writeKeys('sync', { [KEY]: { v: 1, ...settings } })
}

export function onSettingsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
