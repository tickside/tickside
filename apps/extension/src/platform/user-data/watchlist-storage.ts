import { z } from 'zod/mini'

import { isInstrumentId } from '@tickside/core/domain/instrument'
import { DEFAULT_GROUPS, type WatchlistGroup } from '@/domain/watchlist'

import { onKeysChanged, readKeys, removeKeys } from '../storage'
import { writeKeepingUnknown } from './compat'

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
const GROUP_PREFIX = `${PREFIX}group.`
const groupKey = (id: string) => `${GROUP_PREFIX}${id}`
/** Whether a sync key belongs to the watchlist (for the backup). */
export const isWatchlistKey = (key: string) => key.startsWith(PREFIX)

const indexSchema = z.object({ v: z.literal(1), order: z.array(z.string()) })
const groupSchema = z.object({ v: z.literal(1), name: z.string(), items: z.array(z.string()) })
const knownFields = (key: string) =>
  Object.keys(key === INDEX_KEY ? indexSchema.shape : groupSchema.shape)

/**
 * Reads all groups in display order. Only when sync holds no watchlist at all (first run) is the
 * default group seeded, under a random id so it can never land on a group of another computer
 * whose data has not synced down yet (ADR 0021).
 */
export async function loadWatchlist(): Promise<WatchlistGroup[]> {
  const stored = await readKeys('sync', null)
  const groups = parseGroups(stored)
  if (!groups) {
    const defaults = DEFAULT_GROUPS.map((group) => ({
      ...group,
      id: crypto.randomUUID().slice(0, 8),
      items: [...group.items],
    }))
    await saveWatchlist(defaults, [])
    return defaults
  }
  return groups
}

/** Reads the groups without seeding defaults (the background must not write user data). */
export async function peekWatchlist(): Promise<WatchlistGroup[]> {
  return parseGroups(await readKeys('sync', null)) ?? []
}

/**
 * The groups in the index's order, then any group the index does not list, by id: another
 * computer's index can win a sync race, and an index from a newer version may not be readable.
 * Either way the groups are still there and are shown rather than lost. Unreadable groups are
 * skipped (and never rewritten). `null` only when there is no watchlist data at all.
 */
export function parseGroups(stored: Record<string, unknown>): WatchlistGroup[] | null {
  const ids = Object.keys(stored)
    .filter((key) => key.startsWith(GROUP_PREFIX))
    .map((key) => key.slice(GROUP_PREFIX.length))
  if (!(INDEX_KEY in stored) && ids.length === 0) return null
  const index = indexSchema.safeParse(stored[INDEX_KEY])
  if (!index.success) console.warn('[tickside] watchlist order unreadable; rebuilding it')
  const listed = index.success ? index.data.order : []
  const order = [...new Set([...listed, ...ids.filter((id) => !listed.includes(id)).toSorted()])]
  return order.flatMap((id) => {
    const group = groupSchema.safeParse(stored[groupKey(id)])
    if (!group.success) {
      if (stored[groupKey(id)] !== undefined)
        console.warn(`[tickside] skipping unreadable watchlist group ${id}`)
      return []
    }
    return [{ id, name: group.data.name, items: group.data.items.filter(isInstrumentId) }]
  })
}

const content = (group: WatchlistGroup) => JSON.stringify([group.name, group.items])

/**
 * Persists the difference between `previous` (what storage holds) and `next`: removal of deleted
 * groups first (were the write after it cut short, a deleted group left in storage would come back
 * as one the index misses), then changed groups and the order if it changed, in one write.
 */
export async function saveWatchlist(
  next: readonly WatchlistGroup[],
  previous: readonly WatchlistGroup[],
): Promise<void> {
  // By content, not reference: after a reload (this page's own write comes back as a change) the
  // stored copy is new objects, and rewriting every group would put back another device's older
  // version of a group this page never touched.
  const before = new Map(previous.map((group) => [group.id, content(group)]))
  const writes: Record<string, { v: number } & Record<string, unknown>> = {}
  for (const group of next) {
    if (before.get(group.id) !== content(group)) {
      writes[groupKey(group.id)] = { v: 1, name: group.name, items: group.items }
    }
  }
  const order = next.map((group) => group.id)
  if (order.join('\n') !== previous.map((group) => group.id).join('\n')) {
    writes[INDEX_KEY] = { v: 1, order }
  }
  const removed = previous.filter((group) => !next.some((g) => g.id === group.id))
  await removeKeys(
    'sync',
    removed.map((group) => groupKey(group.id)),
  )
  await writeKeepingUnknown(writes, knownFields)
}

/** Notifies when any watchlist key changes (another page, or another device via sync). */
export function onWatchlistChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.some((key) => key.startsWith(PREFIX))) listener()
  })
}
