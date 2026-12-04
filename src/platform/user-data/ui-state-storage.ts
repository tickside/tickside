import { z } from 'zod/mini'

import { readKeys, writeKeys } from '../storage'

export interface WatchlistSort {
  /** Column id; validated by the feature (an unknown id means "not sorted"). */
  column: string
  direction: 'asc' | 'desc'
}

/** Per-device UI state (`chrome.storage.local`, key `ui`): not worth syncing across machines. */
export interface UiState {
  activeGroupId: string | null
  /** View-only ordering of the watchlist; `null` keeps the user's own order. */
  watchlistSort: WatchlistSort | null
}

const KEY = 'ui'
// Fields are individually optional so state written by an older version still loads.
const uiSchema = z.object({
  v: z.literal(1),
  activeGroupId: z.optional(z.nullable(z.string())),
  watchlistSort: z.optional(
    z.nullable(z.object({ column: z.string(), direction: z.enum(['asc', 'desc']) })),
  ),
})

export async function loadUiState(): Promise<UiState> {
  const parsed = uiSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { activeGroupId: null, watchlistSort: null }
  return {
    activeGroupId: parsed.data.activeGroupId ?? null,
    watchlistSort: parsed.data.watchlistSort ?? null,
  }
}

export async function saveUiState(state: UiState): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...state } })
}
