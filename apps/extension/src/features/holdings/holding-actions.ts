import type { TradeContext } from '@/compute/holdings'
import { HoldingsError, type Holding } from '@/domain/holdings'
import type { HoldingsStore } from '@/stores/holdings'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { taipeiDate } from '@tickside/core/domain/market'
import { toast } from '@/ui/toast/toast'

import { readableMessage } from './holdings-view'

/**
 * Removals with an undo in the toast (frontend.md「破壞性動作立即執行」). The rules are the store's:
 * a `HoldingsError` becomes a warning toast with its own message, the change not made.
 */

/** Runs `change`; a broken rule is shown and reported as `false`. */
export function attempt(change: () => void): boolean {
  try {
    change()
    return true
  } catch (error) {
    if (!(error instanceof HoldingsError)) throw error
    toast(readableMessage(error.message, taipeiDate(new Date())), { tone: 'warning' })
    return false
  }
}

const sameTrades = (a: Holding['trades'] | undefined, b: Holding['trades'] | undefined) =>
  JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

/**
 * Removes the trade (or split / capital reduction) at `index`. The undo puts the whole history back as it was, the trade in its
 * place among same-day trades (their order is their sequence), and only while nothing else has
 * changed since: otherwise it would undo that change too, perhaps another device's.
 */
export function removeTradeWithUndo(
  store: HoldingsStore,
  id: InstrumentId,
  index: number,
  context: TradeContext,
): boolean {
  const before = store.holdingOf(id)
  if (!before) return false
  if (!attempt(() => store.removeTrade(id, index, context))) return false
  const expected = before.trades.filter((_, i) => i !== index)
  const what = before.trades[index]?.side === 'adjust' ? '這筆分割／減資' : '這筆交易'
  toast(expected.length === 0 ? `已刪除${what}，這檔已沒有紀錄` : `已刪除${what}`, {
    action: {
      label: '復原',
      run: () => {
        const current = store.holdingOf(id)
        if (!sameTrades(current?.trades, expected)) {
          toast('這檔之後又有變動，無法復原', { tone: 'warning' })
          return
        }
        // `restore` puts back a removed holding whole; the rest of this one goes first.
        attempt(() => {
          if (!current) return store.restore(before)
          store.removeHolding(id)
          try {
            store.restore(before)
          } catch (error) {
            // Over a limit after all: keep what there was rather than nothing.
            store.restore(current)
            throw error
          }
        })
      },
    },
  })
  return true
}

/** Removes every trade of `id`; the undo is the store's `restore`. */
export function removeHoldingWithUndo(store: HoldingsStore, id: InstrumentId, name: string) {
  const removed = store.removeHolding(id)
  if (!removed) return
  toast(`已刪除${name}的全部紀錄`, {
    action: { label: '復原', run: () => attempt(() => store.restore(removed)) },
  })
}
