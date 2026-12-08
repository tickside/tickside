import type { InstrumentId } from '@tickside/core/domain/instrument'

/**
 * Watchlist groups and the pure operations on them. Persistence lives in platform/user-data,
 * reactive state in stores/; both delegate every change to these functions.
 */
export interface WatchlistGroup {
  id: string
  name: string
  items: InstrumentId[]
}

/**
 * Each group is stored as its own `chrome.storage.sync` item (8 KB cap). 200 ids of ~12 bytes
 * stay far below it and are more than a glanceable list should hold.
 */
export const MAX_ITEMS_PER_GROUP = 200
export const MAX_GROUPS = 20
export const MAX_GROUP_NAME_LENGTH = 12

export class WatchlistError extends Error {
  override readonly name = 'WatchlistError'
}

export function normalizeGroupName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new WatchlistError('群組名稱不可空白')
  // Cap by user-perceived characters so emoji and combining marks are never split.
  const graphemes = Array.from(new Intl.Segmenter('zh-TW').segment(trimmed), (part) => part.segment)
  return graphemes.slice(0, MAX_GROUP_NAME_LENGTH).join('')
}

export function addItem(group: WatchlistGroup, id: InstrumentId): WatchlistGroup {
  if (group.items.includes(id)) return group
  if (group.items.length >= MAX_ITEMS_PER_GROUP) {
    throw new WatchlistError(`每個群組最多 ${MAX_ITEMS_PER_GROUP} 檔`)
  }
  return { ...group, items: [...group.items, id] }
}

/**
 * Puts `id` in front of the item now at `before` (`items.length` = at the end): a pinned tile
 * dropped on the list. An id already in the group moves there; a full group throws.
 */
export function insertItem(
  group: WatchlistGroup,
  id: InstrumentId,
  before: number,
): WatchlistGroup {
  const target = group.items[before]
  if (target === id) return group
  const rest = addItem(group, id).items.filter((item) => item !== id)
  rest.splice(target === undefined ? rest.length : rest.indexOf(target), 0, id)
  return { ...group, items: rest }
}

export function removeItem(group: WatchlistGroup, id: InstrumentId): WatchlistGroup {
  return group.items.includes(id) ? { ...group, items: group.items.filter((i) => i !== id) } : group
}

/** Moves the item at `from` to `to`; out-of-range indices leave the group unchanged. */
export function moveItem(group: WatchlistGroup, from: number, to: number): WatchlistGroup {
  const { items } = group
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return group
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return { ...group, items: next }
}

/** Moves `id` to the top of the group's stored order. */
export function pinItem(group: WatchlistGroup, id: InstrumentId): WatchlistGroup {
  const index = group.items.indexOf(id)
  return index > 0 ? moveItem(group, index, 0) : group
}

/**
 * Copies (or, with `move`, moves) an instrument from one group to another in a single update, so
 * a move can never leave it in neither or both groups. Copying into a group that already holds
 * it is a no-op there; a move then simply removes it from the source.
 */
export function transferItem(
  groups: readonly WatchlistGroup[],
  id: InstrumentId,
  fromId: string,
  toId: string,
  { move }: { move: boolean },
): WatchlistGroup[] {
  if (fromId === toId) return [...groups]
  const target = groups.find((group) => group.id === toId)
  if (!target) throw new WatchlistError('找不到目標群組')
  const filled = addItem(target, id)
  return groups.map((group) => {
    if (group.id === toId) return filled
    if (move && group.id === fromId) return removeItem(group, id)
    return group
  })
}

export function renameGroup(group: WatchlistGroup, name: string): WatchlistGroup {
  return { ...group, name: normalizeGroupName(name) }
}

export function createGroup(
  existing: readonly WatchlistGroup[],
  name: string,
  makeId: () => string,
): WatchlistGroup {
  if (existing.length >= MAX_GROUPS) throw new WatchlistError(`最多 ${MAX_GROUPS} 個群組`)
  return { id: makeId(), name: normalizeGroupName(name), items: [] }
}

/** The last group cannot be deleted: the app always has somewhere to add an instrument. */
export function canDeleteGroup(groups: readonly Pick<WatchlistGroup, 'id'>[]): boolean {
  return groups.length > 1
}

/** A deleted group and where it was, enough to undo the deletion. */
export interface RemovedGroup {
  group: WatchlistGroup
  index: number
}

export function deleteGroup(
  groups: readonly WatchlistGroup[],
  id: string,
): { groups: WatchlistGroup[]; removed: RemovedGroup } {
  const index = groups.findIndex((group) => group.id === id)
  if (index < 0) throw new WatchlistError('找不到群組')
  if (!canDeleteGroup(groups)) throw new WatchlistError('至少要保留一個群組')
  return {
    groups: groups.filter((group) => group.id !== id),
    removed: { group: groups[index]!, index },
  }
}

/** Puts a deleted group back at its old position (or the end, if the list got shorter). */
export function restoreGroup(
  groups: readonly WatchlistGroup[],
  { group, index }: RemovedGroup,
): WatchlistGroup[] {
  if (groups.some((existing) => existing.id === group.id)) return [...groups]
  if (groups.length >= MAX_GROUPS) throw new WatchlistError(`最多 ${MAX_GROUPS} 個群組`)
  const next = [...groups]
  next.splice(Math.min(index, next.length), 0, group)
  return next
}

/** Moves the group at `from` to `to`; out-of-range indices leave the order unchanged. */
export function moveGroup(
  groups: readonly WatchlistGroup[],
  from: number,
  to: number,
): WatchlistGroup[] {
  if (from === to || from < 0 || to < 0 || from >= groups.length || to >= groups.length) {
    return [...groups]
  }
  const next = [...groups]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

export const DEFAULT_GROUPS: readonly WatchlistGroup[] = [
  {
    id: 'default',
    name: '自選',
    items: ['tse:2330', 'tse:2317', 'tse:2454', 'tse:0050', 'fut:WTX&', 'us:NVDA'],
  },
]
