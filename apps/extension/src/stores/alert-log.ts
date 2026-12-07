import { computed, shallowRef } from 'vue'

import {
  loadAlertLog,
  onAlertLogChanged,
  type AlertLogEntry,
} from '@/platform/user-data/alert-log-storage'

import { useUi, type UiStore } from './ui'

/**
 * The alert history the background writes (read only here), with this device's unread count.
 * `onArrival` reports entries that appear while the page is open, for an in-app toast.
 */
export function createAlertLogStore(ui: UiStore = useUi()) {
  const entries = shallowRef<AlertLogEntry[]>([])
  const listeners = new Set<(added: AlertLogEntry[]) => void>()
  let newest = 0

  const reload = async (announce: boolean) => {
    const next = await loadAlertLog()
    const added = next.filter((entry) => entry.at > newest)
    newest = Math.max(newest, ...next.map((entry) => entry.at))
    entries.value = next
    if (announce && added.length > 0) for (const listener of listeners) listener(added)
  }
  const ready = reload(false)
  onAlertLogChanged(() => void reload(true))

  const seenAt = computed(() => ui.state.value.alertsSeenAt ?? 0)
  return {
    /** Newest first. */
    entries: computed(() => entries.value.toReversed()),
    ready,
    unread: computed(() => entries.value.filter((entry) => entry.at > seenAt.value).length),
    seenAt,
    markSeen() {
      const latest = entries.value.at(-1)?.at
      if (latest && latest > seenAt.value) ui.set('alertsSeenAt', latest)
    },
    onArrival(listener: (added: AlertLogEntry[]) => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type AlertLogStore = ReturnType<typeof createAlertLogStore>

let store: AlertLogStore | undefined

export function useAlertLog(): AlertLogStore {
  store ??= createAlertLogStore()
  return store
}
