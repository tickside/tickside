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

/** Throws unless `group` has room for `count` more items, naming how many are left. */
function assertRoom(group: WatchlistGroup, count: number): void {
  const free = MAX_ITEMS_PER_GROUP - group.items.length
  if (count > free) {
    throw new WatchlistError(
      free > 0
        ? `「${group.name}」只剩 ${free} 個空位（每個群組最多 ${MAX_ITEMS_PER_GROUP} 檔）`
        : `「${group.name}」已滿（每個群組最多 ${MAX_ITEMS_PER_GROUP} 檔）`,
    )
  }
}

/**
 * Appends every id not yet in the group, in the given order. All or nothing: when they do not
 * all fit, nothing is added, so a batch never silently lands half-way.
 */
export function addItems(group: WatchlistGroup, ids: readonly InstrumentId[]): WatchlistGroup {
  const present = new Set(group.items)
  const fresh = [...new Set(ids)].filter((id) => !present.has(id))
  if (fresh.length === 0) return group
  assertRoom(group, fresh.length)
  return { ...group, items: [...group.items, ...fresh] }
}

export function removeItems(group: WatchlistGroup, ids: readonly InstrumentId[]): WatchlistGroup {
  const drop = new Set(ids)
  const items = group.items.filter((id) => !drop.has(id))
  return items.length === group.items.length ? group : { ...group, items }
}

/**
 * Moves `ids` as one block, keeping their relative order, in front of the item `before`
 * (`null` = to the end). When `before` is itself being moved, the block lands in front of the
 * first unmoved item after it, so "in front of the first item" is always "to the top".
 */
export function moveItemsBefore(
  group: WatchlistGroup,
  ids: readonly InstrumentId[],
  before: InstrumentId | null,
): WatchlistGroup {
  const moving = new Set(ids.filter((id) => group.items.includes(id)))
  if (moving.size === 0) return group
  let anchor: InstrumentId | null = null
  if (before !== null) {
    const start = group.items.indexOf(before)
    // The anchor left the group meanwhile (synced away, a stale drop target): moving the block
    // to the end instead would not be what the user asked for.
    if (start < 0) return group
    anchor = group.items.slice(start).find((id) => !moving.has(id)) ?? null
  }
  const block = group.items.filter((id) => moving.has(id))
  const rest = group.items.filter((id) => !moving.has(id))
  const at = anchor === null ? rest.length : rest.indexOf(anchor)
  const items = [...rest.slice(0, at), ...block, ...rest.slice(at)]
  return items.every((id, i) => id === group.items[i]) ? group : { ...group, items }
}

export function moveItemsToTop(group: WatchlistGroup, ids: readonly InstrumentId[]) {
  return moveItemsBefore(group, ids, group.items[0] ?? null)
}

export function moveItemsToBottom(group: WatchlistGroup, ids: readonly InstrumentId[]) {
  return moveItemsBefore(group, ids, null)
}

/**
 * Stores `order` as the group's order. Ids no longer in the group are skipped and items missing
 * from `order` (added meanwhile, e.g. synced from another computer) follow at the end in their
 * current order, so an order computed a moment ago never drops or resurrects an item.
 */
export function reorderItems(
  group: WatchlistGroup,
  order: readonly InstrumentId[],
): WatchlistGroup {
  const present = new Set(group.items)
  const ordered = [...new Set(order)].filter((id) => present.has(id))
  const listed = new Set(ordered)
  const items = [...ordered, ...group.items.filter((id) => !listed.has(id))]
  return items.every((id, i) => id === group.items[i]) ? group : { ...group, items }
}

/**
 * `transferItem` for many ids in one update: copies them into `toId` (appended, skipping ones
 * already there) and, with `move`, removes them from `fromId`. All or nothing on the target's cap.
 */
export function transferItems(
  groups: readonly WatchlistGroup[],
  ids: readonly InstrumentId[],
  fromId: string,
  toId: string,
  { move }: { move: boolean },
): WatchlistGroup[] {
  if (fromId === toId) return [...groups]
  const target = groups.find((group) => group.id === toId)
  if (!target) throw new WatchlistError('找不到目標群組')
  const filled = addItems(target, ids)
  return groups.map((group) => {
    if (group.id === toId) return filled
    if (move && group.id === fromId) return removeItems(group, ids)
    return group
  })
}

/**
 * Undoes a `transferItems` move in one update: `added` (the ids the target did not have before)
 * leave the target, and `ids` return to the source in `sourceOrder`. All or nothing: when the
 * source has filled up meanwhile, nothing changes, so the items are never left in neither group.
 */
export function returnTransferredItems(
  groups: readonly WatchlistGroup[],
  { ids, added, fromId, toId, sourceOrder }: ReturnedTransfer,
): WatchlistGroup[] {
  const source = groups.find((group) => group.id === fromId)
  if (!source) throw new WatchlistError('找不到原本的群組')
  const back = reorderItems(addItems(source, ids), sourceOrder)
  return groups.map((group) => {
    if (group.id === fromId) return back
    if (group.id === toId) return removeItems(group, added)
    return group
  })
}

export interface ReturnedTransfer {
  ids: readonly InstrumentId[]
  added: readonly InstrumentId[]
  fromId: string
  toId: string
  sourceOrder: readonly InstrumentId[]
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
