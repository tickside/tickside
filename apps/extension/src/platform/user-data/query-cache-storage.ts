import { z } from 'zod/mini'

import { readKeys, writeKeys } from '../storage'

/**
 * Snapshot of selected TanStack Query results in `chrome.storage.local` (key `query-cache`), so a
 * freshly opened popup can paint the last known data before the network answers.
 *
 * Bump CACHE_VERSION whenever the shape of a persisted query's data changes: older snapshots are
 * then ignored instead of being rendered with the wrong shape.
 */
export const CACHE_VERSION = 1

export interface CachedQuery {
  key: unknown[]
  data: unknown
  updatedAt: number
}

const KEY = 'query-cache'
const snapshotSchema = z.object({
  v: z.literal(CACHE_VERSION),
  entries: z.array(
    z.object({ key: z.array(z.unknown()), data: z.unknown(), updatedAt: z.number() }),
  ),
})

export async function loadQueryCache(): Promise<CachedQuery[]> {
  const parsed = snapshotSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  return parsed.success ? parsed.data.entries : []
}

export async function saveQueryCache(entries: CachedQuery[]): Promise<void> {
  await writeKeys('local', { [KEY]: { v: CACHE_VERSION, entries } })
}
