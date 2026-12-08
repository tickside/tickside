import { computed } from 'vue'

import {
  activeMembers,
  addAlert,
  isSpent,
  rearmAlert,
  removeAlert,
  restoreAlert,
  setAlertEnabled,
  setInstrumentMuted,
  targetMembers,
  updateAlert,
  type Alert,
  AlertError,
  type AlertDraft,
} from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { loadAlerts, onAlertsChanged, saveAlerts } from '@/platform/user-data/alerts-storage'

import { canCombine } from '@/compute/alert-metrics'

import { createPersistedState } from './persisted-state'
import { useWatchlist, type WatchlistStore } from './watchlist'

function assertCombinable(draft: AlertDraft) {
  if (!canCombine(draft.conditions)) throw new AlertError('盤後的籌碼條件只能和籌碼條件一起設定')
}

export type AlertStatus = 'watching' | 'spent' | 'paused' | 'orphaned'

/**
 * Alerts (synced, one item each; docs/plans/alerts-v2.md). The background records what fired;
 * pages create, edit, pause and re-arm. Group targets resolve against the watchlist store.
 * Mutations throw `AlertError` for user-facing limits.
 */
export function createAlertsStore(watchlist: WatchlistStore = useWatchlist()) {
  const alerts = createPersistedState<Alert[]>({
    load: loadAlerts,
    save: saveAlerts,
    subscribe: onAlertsChanged,
  })
  const list = computed<readonly Alert[]>(() => alerts.state.value ?? [])
  const groups = computed(() => watchlist.groups.value ?? [])

  const membersOf = (alert: Alert) => targetMembers(alert, groups.value)
  function statusOf(alert: Alert): AlertStatus {
    const members = membersOf(alert)
    if (!members) return 'orphaned'
    if (!alert.enabled) return 'paused'
    return isSpent(alert, members) ? 'spent' : 'watching'
  }

  return {
    alerts: list,
    groups,
    ready: alerts.ready,
    flush: alerts.flush,
    membersOf,
    statusOf,
    /** Instruments an active alert names one by one (group-wide alerts would mark every row). */
    watched: computed(
      () =>
        new Set(
          list.value
            .filter((alert) => alert.target.kind === 'instruments')
            .flatMap((alert) => activeMembers(alert, groups.value)),
        ),
    ),
    /** Alerts whose target includes the instrument, muted or not. */
    covering: (id: InstrumentId) => list.value.filter((alert) => membersOf(alert)?.includes(id)),
    /** How many alerts check the instrument now. */
    activeCount: (id: InstrumentId) =>
      list.value.filter((alert) => activeMembers(alert, groups.value).includes(id)).length,
    activeTotal: computed(
      () => list.value.filter((alert) => statusOf(alert) === 'watching').length,
    ),
    find: (id: string) => list.value.find((alert) => alert.id === id),
    /** Returns the new alert's id. */
    add(draft: AlertDraft): string {
      assertCombinable(draft)
      const id = crypto.randomUUID().slice(0, 8)
      alerts.update((current) => addAlert(current, draft, { id, now: Date.now() }))
      return id
    },
    update(id: string, draft: AlertDraft) {
      assertCombinable(draft)
      alerts.update((current) => updateAlert(current, id, draft))
    },
    /** Removes and returns what `restore` needs to undo it. */
    remove(id: string): { alert: Alert; index: number } | null {
      const index = list.value.findIndex((alert) => alert.id === id)
      const alert = list.value[index]
      alerts.update((current) => removeAlert(current, id))
      return alert ? { alert, index } : null
    },
    restore(removed: { alert: Alert; index: number }) {
      alerts.update((current) => restoreAlert(current, removed.alert, removed.index))
    },
    rearm(id: string, instrument?: InstrumentId) {
      alerts.update((current) => rearmAlert(current, id, instrument))
    },
    setEnabled(id: string, enabled: boolean) {
      alerts.update((current) => setAlertEnabled(current, id, enabled))
    },
    setMuted(id: string, instrument: InstrumentId, muted: boolean) {
      alerts.update((current) => setInstrumentMuted(current, id, instrument, muted))
    },
  }
}

export type AlertsStore = ReturnType<typeof createAlertsStore>

let store: AlertsStore | undefined

export function useAlerts(): AlertsStore {
  store ??= createAlertsStore()
  return store
}
