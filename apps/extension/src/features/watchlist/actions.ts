import type { InstrumentId } from '@tickside/core/domain/instrument'
import { WatchlistError } from '@/domain/watchlist'
import { useWatchlist } from '@/stores/watchlist'
import { toast } from '@/ui/toast/toast'

/**
 * Watchlist changes started from anywhere in the app (search, detail page, market lists, group
 * management), with the same feedback everywhere: limits become a warning toast, and changes the
 * user may not have meant to make offer an undo.
 */

/** Runs a store mutation; a user-facing limit (WatchlistError) becomes a warning toast. */
export function attempt(action: () => void): boolean {
  try {
    action()
    return true
  } catch (error) {
    if (!(error instanceof WatchlistError)) throw error
    toast(error.message, { tone: 'warning' })
    return false
  }
}

const groupName = (groupId: string) =>
  useWatchlist().groups.value?.find((group) => group.id === groupId)?.name ?? '群組'

export function addToGroup(id: InstrumentId, groupId: string, label: string): void {
  const watchlist = useWatchlist()
  if (!attempt(() => watchlist.add(id, groupId))) return
  toast(`已把${label}加入「${groupName(groupId)}」`, {
    action: { label: '復原', run: () => watchlist.remove(id, groupId) },
  })
}

/**
 * A pinned tile dropped on the watchlist: joins the current group in front of the item now at
 * `before` (`null` = the list is sorted, so the end). Dropped on an item already in the group it
 * moves there, but not while sorted: moving to the end of an order nobody sees would be a silent
 * change, so it only says it is already there.
 */
export function dropIntoGroup(id: InstrumentId, label: string, before: number | null): void {
  const watchlist = useWatchlist()
  const group = watchlist.activeGroup.value
  if (!group) return
  const isNew = !group.items.includes(id)
  if (!isNew && before === null) {
    toast(`「${group.name}」已經有${label}`)
    return
  }
  if (!attempt(() => watchlist.insertAt(id, before ?? group.items.length, group.id)) || !isNew)
    return
  toast(`已把${label}加入「${group.name}」`, {
    action: { label: '復原', run: () => watchlist.remove(id, group.id) },
  })
}

export function removeFromGroup(id: InstrumentId, groupId: string, label: string): void {
  const watchlist = useWatchlist()
  const group = watchlist.groups.value?.find((g) => g.id === groupId)
  const index = group?.items.indexOf(id) ?? -1
  if (index < 0) return
  watchlist.remove(id, groupId)
  toast(`已把${label}移出「${group!.name}」`, {
    action: {
      label: '復原',
      run: () =>
        attempt(() => {
          watchlist.add(id, groupId)
          // Back where it was, not at the end.
          const items = watchlist.groups.value?.find((g) => g.id === groupId)?.items ?? []
          watchlist.move(items.length - 1, Math.min(index, items.length - 1), groupId)
        }),
    },
  })
}

export function deleteGroupWithUndo(groupId: string): void {
  const watchlist = useWatchlist()
  let removed: ReturnType<typeof watchlist.deleteGroup> | undefined
  if (!attempt(() => (removed = watchlist.deleteGroup(groupId))) || !removed) return
  const restore = removed
  toast(`已刪除群組「${restore.group.name}」（${restore.group.items.length} 檔）`, {
    action: { label: '復原', run: () => attempt(() => watchlist.restoreGroup(restore)) },
  })
}
