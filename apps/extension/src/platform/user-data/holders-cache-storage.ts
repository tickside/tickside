import { z } from 'zod/mini'

import type { ShareholderDistribution } from '@tickside/core/domain/chips'

import { readKeys, writeKeys } from '../storage'

/**
 * One security's slice of TDCC's weekly shareholding table (`chrome.storage.local`, key
 * `holders-cache`). The whole-market CSV is ~2.4 MB and changes once a week, so the chips tab keeps
 * only the codes it has shown instead of downloading the table on every open.
 */
export interface HolderSlice {
  distribution: ShareholderDistribution
  /** When the whole table was downloaded (epoch ms). */
  fetchedAt: number
}

const KEY = 'holders-cache'
/** Codes kept; the least recently fetched are dropped first. ~1 KB each. */
const MAX_ENTRIES = 40

const sliceSchema = z.object({
  distribution: z.object({
    date: z.string(),
    levels: z.array(
      z.object({ level: z.number(), holders: z.number(), shares: z.number(), ratio: z.number() }),
    ),
    totalHolders: z.number(),
    totalShares: z.number(),
  }),
  fetchedAt: z.number(),
})
const cacheSchema = z.object({ v: z.literal(1), entries: z.record(z.string(), sliceSchema) })

async function loadAll(): Promise<Record<string, HolderSlice>> {
  const parsed = cacheSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  return parsed.success ? parsed.data.entries : {}
}

export async function loadHolderSlice(code: string): Promise<HolderSlice | null> {
  return (await loadAll())[code] ?? null
}

export async function saveHolderSlice(code: string, slice: HolderSlice): Promise<void> {
  const entries = { ...(await loadAll()), [code]: slice }
  const kept = Object.entries(entries)
    .toSorted(([, a], [, b]) => b.fetchedAt - a.fetchedAt)
    .slice(0, MAX_ENTRIES)
  await writeKeys('local', { [KEY]: { v: 1, entries: Object.fromEntries(kept) } })
}
