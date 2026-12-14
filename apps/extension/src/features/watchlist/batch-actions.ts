import type { InstrumentId } from '@tickside/core/domain/instrument'
import { useWatchlist } from '@/stores/watchlist'
import { dismissToast, toast } from '@/ui/toast/toast'

import { attempt } from './actions'
import { SORT_LABEL, sortedOrder, type SortKey } from './group-items'

/**
 * The group management page's batch changes, each with the app's usual feedback: limits become a
 * warning toast (`attempt`), and anything that sends rows out of view, out of the group or into
 * another group says what happened and offers 復原. Kept apart from `actions.ts`, which the
 * home page loads, so these only load with the management page.
 *
 * `what` names the rows for the toast ("台積電", "3 檔"). Every function returns whether the
 * change was made.
 */

const groupOf = (groupId: string) =>
  useWatchlist().groups.value?.find((group) => group.id === groupId)

const itemsOf = (groupId: string): readonly InstrumentId[] => groupOf(groupId)?.items ?? []
const nameOf = (groupId: string) => groupOf(groupId)?.name ?? '群組'

/** Runs a reordering; when it changed the order, offers to put the old order back. */
function reorderWithUndo(groupId: string, change: () => void, message: string): boolean {
  const before = itemsOf(groupId)
  if (!attempt(change)) return false
  if (sameOrder(before, itemsOf(groupId))) return false
  toast(message, {
    action: { label: '復原', run: () => attempt(() => useWatchlist().reorder(before, groupId)) },
  })
  return true
}

/** "已把台積電…" but "已把 3 檔…": a count gets a space after the verb. */
const spaced = (what: string) => (/^\d/.test(what) ? ` ${what}` : what)

const sameOrder = (a: readonly InstrumentId[], b: readonly InstrumentId[]) =>
  a.length === b.length && a.every((id, index) => id === b[index])

export function moveToTop(groupId: string, ids: readonly InstrumentId[], what: string) {
  return reorderWithUndo(
    groupId,
    () => useWatchlist().moveManyToTop(ids, groupId),
    `已把${spaced(what)}移到最上`,
  )
}

export function moveToBottom(groupId: string, ids: readonly InstrumentId[], what: string) {
  return reorderWithUndo(
    groupId,
    () => useWatchlist().moveManyToBottom(ids, groupId),
    `已把${spaced(what)}移到最下`,
  )
}

/** In front of `before` (named `beforeName`), or to the end when `before` is `null`. */
export function moveBefore(
  groupId: string,
  ids: readonly InstrumentId[],
  before: InstrumentId | null,
  what: string,
  beforeName: string,
) {
  return reorderWithUndo(
    groupId,
    () => useWatchlist().moveManyBefore(ids, before, groupId),
    before === null ? `已把${spaced(what)}移到最下` : `已把${spaced(what)}移到${beforeName}前面`,
  )
}

/**
 * A move the user sees happen (a drag, Alt+↑↓): no toast for a single row, since nothing went out
 * of view; moving several rows still offers to undo it. A quiet move also dismisses the toast
 * still showing: every undo here puts back a whole earlier order, so an older 復原 would silently
 * take this move back too.
 */
export function moveQuietly(
  groupId: string,
  change: () => void,
  ids: readonly InstrumentId[],
  what: string,
): boolean {
  if (ids.length > 1) return reorderWithUndo(groupId, change, `已移動${spaced(what)}`)
  const before = itemsOf(groupId)
  const moved = attempt(change) && !sameOrder(before, itemsOf(groupId))
  if (moved) dismissToast()
  return moved
}

/** Sorts once and stores the result as the group's own order. */
export function sortGroup(groupId: string, key: SortKey, nameOfItem: (id: InstrumentId) => string) {
  const order = sortedOrder(itemsOf(groupId), key, nameOfItem)
  const changed = reorderWithUndo(
    groupId,
    () => useWatchlist().reorder(order, groupId),
    `已依${SORT_LABEL[key]}重新排列「${nameOf(groupId)}」`,
  )
  if (!changed) toast(`「${nameOf(groupId)}」已經是依${SORT_LABEL[key]}排列`)
  return changed
}

export function removeItems(groupId: string, ids: readonly InstrumentId[], what: string) {
  const watchlist = useWatchlist()
  const before = itemsOf(groupId)
  const removed = ids.filter((id) => before.includes(id))
  if (removed.length === 0) return false
  if (!attempt(() => watchlist.removeMany(removed, groupId))) return false
  toast(`已把${spaced(what)}移出「${nameOf(groupId)}」`, {
    action: { label: '復原', run: () => restore(groupId, removed, before) },
  })
  return true
}

/** Puts `ids` back into the group, where they were in `order`. */
function restore(groupId: string, ids: readonly InstrumentId[], order: readonly InstrumentId[]) {
  const watchlist = useWatchlist()
  attempt(() => {
    watchlist.addMany(ids, groupId)
    watchlist.reorder(order, groupId)
  })
}

/**
 * Copies `ids` into another group (appended there), or moves them (`move`): out of this one too.
 * Only the rows the target did not have are new there, so undo takes only those back out.
 */
export function transferItems(
  fromId: string,
  toId: string,
  ids: readonly InstrumentId[],
  move: boolean,
  what: string,
) {
  const watchlist = useWatchlist()
  const target = nameOf(toId)
  const sourceBefore = itemsOf(fromId)
  const targetBefore = new Set(itemsOf(toId))
  const fresh = ids.filter((id) => !targetBefore.has(id))
  if (!move && fresh.length === 0) {
    toast(`「${target}」已經有${ids.length === 1 ? what : `這 ${ids.length} 檔`}`)
    return false
  }
  if (!attempt(() => watchlist.transferMany(ids, fromId, toId, move))) return false
  const already = ids.length - fresh.length
  const note = already > 0 && ids.length > 1 ? `（其中 ${already} 檔原本就在）` : ''
  toast(`已把${spaced(what)}${move ? '移到' : '複製到'}「${target}」${note}`, {
    action: {
      label: '復原',
      run: () =>
        attempt(() =>
          move
            ? watchlist.returnTransferred({
                ids,
                added: fresh,
                fromId,
                toId,
                sourceOrder: sourceBefore,
              })
            : watchlist.removeMany(fresh, toId),
        ),
    },
  })
  return true
}

/** Appends a pasted list (only the rows not there yet); undo takes those back out. */
export function addItems(groupId: string, ids: readonly InstrumentId[]) {
  const watchlist = useWatchlist()
  const present = new Set(itemsOf(groupId))
  const fresh = ids.filter((id) => !present.has(id))
  if (fresh.length === 0) return false
  if (!attempt(() => watchlist.addMany(fresh, groupId))) return false
  toast(`已把 ${fresh.length} 檔加入「${nameOf(groupId)}」`, {
    action: { label: '復原', run: () => attempt(() => watchlist.removeMany(fresh, groupId)) },
  })
  return true
}
