import { computed } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import {
  addItem,
  addItems,
  createGroup,
  deleteGroup,
  insertItem,
  moveGroup,
  moveItem,
  moveItemsBefore,
  moveItemsToBottom,
  moveItemsToTop,
  pinItem,
  removeItem,
  removeItems,
  renameGroup,
  reorderItems,
  restoreGroup,
  returnTransferredItems,
  transferItem,
  transferItems,
  WatchlistError,
  type RemovedGroup,
  type ReturnedTransfer,
  type WatchlistGroup,
} from '@/domain/watchlist'
import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'
import {
  loadWatchlist,
  onWatchlistChanged,
  saveWatchlist,
} from '@/platform/user-data/watchlist-storage'

import { createPersistedState } from './persisted-state'
import { createUiStore, useUi, type UiStore } from './ui'

/**
 * Watchlist groups (synced) plus the active group (per device). Every mutation goes through the
 * pure functions in domain/watchlist; they throw `WatchlistError` for user-facing limits.
 */
export function createWatchlistStore(ui: UiStore = createUiStore()) {
  const groups = createPersistedState<WatchlistGroup[]>({
    load: loadWatchlist,
    save: saveWatchlist,
    subscribe: onWatchlistChanged,
  })

  const activeGroup = computed(() => {
    const list = groups.state.value
    if (!list) return undefined
    return list.find((group) => group.id === ui.state.value.activeGroupId) ?? list[0]
  })

  const requireGroup = (groupId?: string): string => {
    const id = groupId ?? activeGroup.value?.id
    if (!id) throw new WatchlistError('自選清單尚未載入')
    return id
  }

  const updateGroup = (groupId: string, change: (group: WatchlistGroup) => WatchlistGroup) =>
    groups.update((list) => list.map((group) => (group.id === groupId ? change(group) : group)))

  return {
    groups: groups.state,
    activeGroup,
    sort: computed(() => ui.state.value.watchlistSort),
    ready: Promise.all([groups.ready, ui.ready]).then(() => undefined),
    flush: () => Promise.all([groups.flush(), ui.flush()]).then(() => undefined),

    setSort(sort: WatchlistSort | null) {
      ui.set('watchlistSort', sort)
    },
    setActiveGroup(groupId: string) {
      ui.set('activeGroupId', groupId)
    },
    add(id: InstrumentId, groupId?: string) {
      updateGroup(requireGroup(groupId), (group) => addItem(group, id))
    },
    /** Puts `id` in front of the item now at `before` (a pinned tile dropped on the list). */
    insertAt(id: InstrumentId, before: number, groupId?: string) {
      updateGroup(requireGroup(groupId), (group) => insertItem(group, id, before))
    },
    remove(id: InstrumentId, groupId?: string) {
      updateGroup(requireGroup(groupId), (group) => removeItem(group, id))
    },
    move(from: number, to: number, groupId?: string) {
      updateGroup(requireGroup(groupId), (group) => moveItem(group, from, to))
    },
    pin(id: InstrumentId, groupId?: string) {
      updateGroup(requireGroup(groupId), (group) => pinItem(group, id))
    },
    /** Copies `id` from the active group (or `fromId`) into `toId`; `move` also removes it. */
    transfer(id: InstrumentId, toId: string, options: { move: boolean; fromId?: string }) {
      const fromId = requireGroup(options.fromId)
      groups.update((list) => transferItem(list, id, fromId, toId, options))
    },
    // Batch operations (the group management page). Each is one storage write; limits throw
    // `WatchlistError` before anything changes.
    addMany(ids: readonly InstrumentId[], groupId: string) {
      updateGroup(groupId, (group) => addItems(group, ids))
    },
    removeMany(ids: readonly InstrumentId[], groupId: string) {
      updateGroup(groupId, (group) => removeItems(group, ids))
    },
    /** Moves `ids` as one block in front of `before` (`null` = to the end). */
    moveManyBefore(ids: readonly InstrumentId[], before: InstrumentId | null, groupId: string) {
      updateGroup(groupId, (group) => moveItemsBefore(group, ids, before))
    },
    moveManyToTop(ids: readonly InstrumentId[], groupId: string) {
      updateGroup(groupId, (group) => moveItemsToTop(group, ids))
    },
    moveManyToBottom(ids: readonly InstrumentId[], groupId: string) {
      updateGroup(groupId, (group) => moveItemsToBottom(group, ids))
    },
    /** Stores `order` as the group's order (also the undo of any reordering). */
    reorder(order: readonly InstrumentId[], groupId: string) {
      updateGroup(groupId, (group) => reorderItems(group, order))
    },
    transferMany(ids: readonly InstrumentId[], fromId: string, toId: string, move: boolean) {
      groups.update((list) => transferItems(list, ids, fromId, toId, { move }))
    },
    /** Undoes a `transferMany` move in one update, or not at all (see `returnTransferredItems`). */
    returnTransferred(transfer: ReturnedTransfer) {
      groups.update((list) => returnTransferredItems(list, transfer))
    },
    /** `activate`: make the new group current (the tab bar's ＋ does; the manage page does not). */
    createGroup(name: string, { activate = true }: { activate?: boolean } = {}): string {
      let created = ''
      groups.update((list) => {
        const group = createGroup(list, name, () => crypto.randomUUID().slice(0, 8))
        created = group.id
        return [...list, group]
      })
      if (activate) ui.set('activeGroupId', created)
      return created
    },
    renameGroup(groupId: string, name: string) {
      updateGroup(groupId, (group) => renameGroup(group, name))
    },
    /** Deletes immediately; the returned record undoes it with `restoreGroup`. */
    deleteGroup(groupId: string): RemovedGroup & { wasActive: boolean } {
      const wasActive = activeGroup.value?.id === groupId
      let removed: RemovedGroup | undefined
      groups.update((list) => {
        const result = deleteGroup(list, groupId)
        removed = result.removed
        return result.groups
      })
      return { ...removed!, wasActive }
    },
    restoreGroup(removed: RemovedGroup & { wasActive?: boolean }) {
      groups.update((list) => restoreGroup(list, removed))
      if (removed.wasActive) ui.set('activeGroupId', removed.group.id)
    },
    moveGroup(from: number, to: number) {
      groups.update((list) => moveGroup(list, from, to))
    },
  }
}

export type WatchlistStore = ReturnType<typeof createWatchlistStore>

let store: WatchlistStore | undefined

/** Page-wide watchlist store, created on first use. */
export function useWatchlist(): WatchlistStore {
  store ??= createWatchlistStore(useUi())
  return store
}
