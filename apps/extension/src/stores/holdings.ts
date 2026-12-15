import { computed } from 'vue'

import {
  addTrade,
  removeHolding,
  removeTrade,
  restoreHolding,
  updateTrade,
  type TradeContext,
} from '@/compute/holdings'
import {
  setHoldingsSettings,
  type Holding,
  type HoldingsSettings,
  type HoldingsState,
} from '@/domain/holdings'
import {
  loadHoldings,
  onHoldingsChanged,
  saveHoldings,
} from '@/platform/user-data/holdings-storage'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionTrade } from '@tickside/core/domain/position'

import { createPersistedState } from './persisted-state'

/**
 * Holdings (synced, ADR 0020). Every change goes through `compute/holdings` and
 * `domain/holdings`, which throw `HoldingsError` for the user's mistakes and sync's limits.
 */
export function createHoldingsStore() {
  const state = createPersistedState<HoldingsState>({
    load: loadHoldings,
    save: saveHoldings,
    subscribe: onHoldingsChanged,
  })

  const update = (change: (current: HoldingsState) => HoldingsState) => state.update(change)
  const holdingOf = (id: InstrumentId): Holding | undefined =>
    state.state.value?.holdings.find((holding) => holding.id === id)

  return {
    state: state.state,
    holdings: computed(() => state.state.value?.holdings),
    settings: computed(() => state.state.value?.settings),
    ready: state.ready,
    flush: state.flush,

    holdingOf,
    addTrade(id: InstrumentId, trade: PositionTrade, context: TradeContext) {
      update((current) => addTrade(current, id, trade, context))
    },
    updateTrade(id: InstrumentId, index: number, trade: PositionTrade, context: TradeContext) {
      update((current) => updateTrade(current, id, index, trade, context))
    },
    removeTrade(id: InstrumentId, index: number, payouts?: readonly DividendPayout[]) {
      update((current) => removeTrade(current, id, index, payouts))
    },
    /** Removes a holding; returns it for an undo (`restore`), `undefined` when there was none. */
    removeHolding(id: InstrumentId): Holding | undefined {
      const removed = holdingOf(id)
      if (removed) update((current) => removeHolding(current, id))
      return removed
    },
    restore(holding: Holding) {
      update((current) => restoreHolding(current, holding))
    },
    setSettings(settings: HoldingsSettings) {
      update((current) => setHoldingsSettings(current, settings))
    },
  }
}

export type HoldingsStore = ReturnType<typeof createHoldingsStore>

let store: HoldingsStore | undefined

/** The page's holdings store, created on first use (nothing is read until a screen needs it). */
export function useHoldings(): HoldingsStore {
  store ??= createHoldingsStore()
  return store
}
