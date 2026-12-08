import { z } from 'zod/mini'

import { isInstrumentId } from '@tickside/core/domain/instrument'
import { DEFAULT_GROUPS, type WatchlistGroup } from '@/domain/watchlist'

import { onKeysChanged, readKeys, removeKeys, writeKeys } from '../storage'

/**
 * Layout in `chrome.storage.sync` (docs/decisions/0007-user-data-storage.md):
 *
 *   watchlist.index        { v: 1, order: string[] }          group ids in display order
 *   watchlist.group.<id>   { v: 1, name: string, items: [] }  one item per group (8 KB cap each)
 *
 * Splitting groups keeps every item small and limits a concurrent edit on another device to the
 * one group it touched.
 */
const PREFIX = 'watchlist.'
const INDEX_KEY = `${PREFIX}index`
const groupKey = (id: string) => `${PREFIX}group.${id}`
/** Whether a sync key belongs to the watchlist (for the backup). */
export const isWatchlistKey = (key: string) => key.startsWith(PREFIX)

const indexSchema = z.object({ v: z.literal(1), order: z.array(z.string()) })
const groupSchema = z.object({ v: z.literal(1), name: z.string(), items: z.array(z.string()) })

/** Reads all groups in display order; seeds the defaults on first run. Corrupt groups are skipped. */
export async function loadWatchlist(): Promise<WatchlistGroup[]> {
  const stored = await readKeys('sync', null)
  const groups = parseGroups(stored)
  if (!groups) {
    const defaults = DEFAULT_GROUPS.map((group) => ({ ...group, items: [...group.items] }))
    await saveWatchlist(defaults, [])
    return defaults
  }
  return groups
}

/** Reads the groups without seeding defaults (the background must not write user data). */
export async function peekWatchlist(): Promise<WatchlistGroup[]> {
  return parseGroups(await readKeys('sync', null)) ?? []
}

function parseGroups(stored: Record<string, unknown>): WatchlistGroup[] | null {
  const index = indexSchema.safeParse(stored[INDEX_KEY])
  if (!index.success) return null
  return index.data.order.flatMap((id) => {
    const group = groupSchema.safeParse(stored[groupKey(id)])
    if (!group.success) {
      console.warn(`[tickside] skipping unreadable watchlist group ${id}`)
      return []
    }
    return [{ id, name: group.data.name, items: group.data.items.filter(isInstrumentId) }]
  })
}

/**
 * Persists the difference between `previous` (what storage holds) and `next` in one write: changed
 * groups, the order if it changed, and removal of deleted groups.
 */
export async function saveWatchlist(
  next: readonly WatchlistGroup[],
  previous: readonly WatchlistGroup[],
): Promise<void> {
  const before = new Map(previous.map((group) => [group.id, group]))
  const writes: Record<string, unknown> = {}
  for (const group of next) {
    const old = before.get(group.id)
    if (old !== group) writes[groupKey(group.id)] = { v: 1, name: group.name, items: group.items }
  }
  const order = next.map((group) => group.id)
  if (order.join('\n') !== previous.map((group) => group.id).join('\n')) {
    writes[INDEX_KEY] = { v: 1, order }
  }
  const removed = previous.filter((group) => !next.some((g) => g.id === group.id))
  await writeKeys('sync', writes)
  await removeKeys(
    'sync',
    removed.map((group) => groupKey(group.id)),
  )
}

/** Notifies when any watchlist key changes (another page, or another device via sync). */
export function onWatchlistChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.some((key) => key.startsWith(PREFIX))) listener()
  })
}
