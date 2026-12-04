import { computed } from 'vue'

import {
  addAlert,
  rearmAlert,
  removeAlert,
  restoreAlert,
  type Alert,
  type AlertCondition,
} from '@/domain/alerts'
import type { InstrumentId } from '@/domain/instrument'
import { loadAlerts, onAlertsChanged, saveAlerts } from '@/platform/user-data/alerts-storage'

import { createPersistedState } from './persisted-state'

/**
 * Price alerts (synced, ADR 0009). The background marks them fired; pages add, remove and re-arm.
 * Mutations throw `AlertError` for user-facing limits.
 */
export function createAlertsStore() {
  const alerts = createPersistedState<Alert[]>({
    load: loadAlerts,
    save: (next) => saveAlerts(next),
    subscribe: onAlertsChanged,
  })
  const list = computed(() => alerts.state.value ?? [])
  return {
    alerts: list,
    ready: alerts.ready,
    flush: alerts.flush,
    /** Instruments with at least one armed alert. */
    watched: computed(
      () => new Set(list.value.filter((a) => a.firedAt === null).map((a) => a.instrumentId)),
    ),
    forInstrument: (id: InstrumentId) => list.value.filter((alert) => alert.instrumentId === id),
    add(instrumentId: InstrumentId, condition: AlertCondition) {
      alerts.update((current) =>
        addAlert(current, instrumentId, condition, {
          id: crypto.randomUUID().slice(0, 8),
          now: Date.now(),
        }),
      )
    },
    /** Removes and returns what `restore` needs to undo it. */
    remove(id: string): { alert: Alert; index: number } | null {
      const index = list.value.findIndex((alert) => alert.id === id)
      const alert = list.value[index]
      alerts.update((current) => removeAlert(current, id))
      return alert ? { alert: { ...alert, condition: { ...alert.condition } }, index } : null
    },
    restore(removed: { alert: Alert; index: number }) {
      alerts.update((current) => restoreAlert(current, removed.alert, removed.index))
    },
    rearm(id: string) {
      alerts.update((current) => rearmAlert(current, id))
    },
  }
}

export type AlertsStore = ReturnType<typeof createAlertsStore>

let store: AlertsStore | undefined

export function useAlerts(): AlertsStore {
  store ??= createAlertsStore()
  return store
}
