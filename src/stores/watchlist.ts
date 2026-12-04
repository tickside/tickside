import { computed } from 'vue'

import type { InstrumentId } from '@/domain/instrument'
import {
  addItem,
  canDeleteGroup,
  createGroup,
  moveItem,
  pinItem,
  removeItem,
  renameGroup,
  transferItem,
  WatchlistError,
  type WatchlistGroup,
} from '@/domain/watchlist'
import { loadUiState, saveUiState, type WatchlistSort } from '@/platform/user-data/ui-state-storage'
import {
  loadWatchlist,
  onWatchlistChanged,
  saveWatchlist,
} from '@/platform/user-data/watchlist-storage'

import { createPersistedState } from './persisted-state'

/**
 * Watchlist groups (synced) plus the active group (per device). Every mutation goes through the
 * pure functions in domain/watchlist; they throw `WatchlistError` for user-facing limits.
 */
export function createWatchlistStore() {
  const groups = createPersistedState<WatchlistGroup[]>({
    load: loadWatchlist,
    save: saveWatchlist,
    subscribe: onWatchlistChanged,
  })
  const ui = createPersistedState({ load: loadUiState, save: saveUiState })

  const activeGroup = computed(() => {
    const list = groups.state.value
    if (!list) return undefined
    return list.find((group) => group.id === ui.state.value?.activeGroupId) ?? list[0]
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
    sort: computed(() => ui.state.value?.watchlistSort ?? null),
    ready: Promise.all([groups.ready, ui.ready]).then(() => undefined),
    flush: () => Promise.all([groups.flush(), ui.flush()]).then(() => undefined),

    setSort(sort: WatchlistSort | null) {
      ui.update((state) => ({ ...state, watchlistSort: sort }))
    },
    setActiveGroup(groupId: string) {
      ui.update((state) => ({ ...state, activeGroupId: groupId }))
    },
    add(id: InstrumentId, groupId?: string) {
      updateGroup(requireGroup(groupId), (group) => addItem(group, id))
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
    createGroup(name: string): string {
      let created = ''
      groups.update((list) => {
        const group = createGroup(list, name, () => crypto.randomUUID().slice(0, 8))
        created = group.id
        return [...list, group]
      })
      ui.update((state) => ({ ...state, activeGroupId: created }))
      return created
    },
    renameGroup(groupId: string, name: string) {
      updateGroup(groupId, (group) => renameGroup(group, name))
    },
    deleteGroup(groupId: string) {
      groups.update((list) => {
        if (!canDeleteGroup(list)) throw new WatchlistError('至少要保留一個群組')
        return list.filter((group) => group.id !== groupId)
      })
    },
  }
}

export type WatchlistStore = ReturnType<typeof createWatchlistStore>

let store: WatchlistStore | undefined

/** Page-wide watchlist store, created on first use. */
export function useWatchlist(): WatchlistStore {
  store ??= createWatchlistStore()
  return store
}
