import { defineBackground } from 'wxt/utils/define-background'

import { fetchQuotes } from '@/data/sources/quotes'
import { fetchTwseHolidays } from '@/data/sources/twse/holiday-schedule'
import {
  clearNotification,
  ensureAlarm,
  notify,
  onAlarm,
  onNotificationClicked,
  openSidePanel,
  setBadge,
} from '@/platform/background-apis'
import { loadAlerts, saveAlerts } from '@/platform/user-data/alerts-storage'
import { loadBackgroundState, saveBackgroundState } from '@/platform/user-data/background-state'
import { setPendingInstrument } from '@/platform/user-data/navigation-storage'
import { loadSettings } from '@/platform/user-data/settings-storage'

import { instrumentOfNotification, runTick } from './tick'

const TICK = 'tick'
/** Chrome's minimum alarm period (ADR 0009). */
const TICK_MINUTES = 0.5

let running: Promise<void> | null = null

/** One tick at a time: an alarm that fires while the previous tick still runs is skipped. */
function tick() {
  running ??= runTick({
    now: () => new Date(),
    loadAlerts,
    saveAlerts,
    loadState: loadBackgroundState,
    saveState: saveBackgroundState,
    loadTrend: async () => (await loadSettings()).trend,
    fetchQuotes: (ids) => fetchQuotes(ids),
    fetchTwHolidays: (year) => fetchTwseHolidays(year),
    notify,
    setBadge,
  })
    .catch((error: unknown) => console.error('[tickside] background tick failed', error))
    .finally(() => (running = null))
}

export default defineBackground(() => {
  void ensureAlarm(TICK, TICK_MINUTES)
  // The badge text is lost when the browser restarts; show the last one until the next tick.
  void loadBackgroundState().then((state) => state.badge && setBadge(state.badge))
  onAlarm(TICK, tick)

  onNotificationClicked((id) => {
    const instrument = instrumentOfNotification(id)
    void (async () => {
      if (instrument) {
        await setPendingInstrument(instrument)
        await openSidePanel()
      }
      await clearNotification(id)
    })()
  })
})
