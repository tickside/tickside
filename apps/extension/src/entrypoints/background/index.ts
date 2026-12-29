import { listingVenueOf } from '@tickside/core/domain/market-day'
import { defineBackground } from 'wxt/utils/define-background'

import { fetchTwseHolidays } from '@tickside/core/data/sources/twse/holiday-schedule'
import { fetchCandles } from '@tickside/core/services/candles'
import { fetchInstitutionalSeries, fetchMarginSeries } from '@tickside/core/services/chip-series'
import { fetchFundamentals } from '@tickside/core/services/fundamentals'
import { fetchQuoteBatch } from '@tickside/core/services/quotes'
import {
  fetchDailyHistories,
  knowsAdjustments,
  refreshAdjustments,
} from '@tickside/core/services/stock-changes'
import {
  clearNotification,
  ensureAlarm,
  notify,
  onAlarm,
  onNotificationClicked,
  onCommand,
  onStartOrInstall,
  openSidePanel,
  setBadge,
  setWorkIcon,
  WORK_MODE_COMMAND,
} from '@/platform/background-apis'
import { takeTurn } from '@/platform/exclusive'
import { logRequestsInDev } from '@/platform/dev-request-log'
import {
  applyEntrySurface,
  loadEntrySurface,
  onEntrySurfaceChanged,
} from '@/platform/entry-surface'
import { marketDaysDb } from '@/platform/market-days-db'
import { hasHostAccess, NASDAQ_ORIGINS } from '@/platform/permissions'
import {
  clearAlertHistory,
  loadAlertHistory,
  saveAlertHistory,
} from '@/platform/user-data/alert-history-storage'
import { appendAlertLog } from '@/platform/user-data/alert-log-storage'
import { loadAlerts, saveAlerts } from '@/platform/user-data/alerts-storage'
import { loadBackgroundState, saveBackgroundState } from '@/platform/user-data/background-state'
import { loadHoldingsOf } from '@/platform/user-data/holdings-storage'
import { setPendingTarget } from '@/platform/user-data/navigation-storage'
import {
  loadSettings,
  onSettingsChanged,
  saveSettings,
} from '@/platform/user-data/settings-storage'
import { peekWatchlist } from '@/platform/user-data/watchlist-storage'

import { createDailyHistory } from './daily-history'
import type { FetchDividends } from './history'
import { runTick, targetOfNotification } from './tick'
import { badgeBlank, createBadgeDisplay, createWorkModeToggle, serial } from './work-mode'

const TICK = 'tick'
/** Chrome's minimum alarm period (ADR 0009). */
const TICK_MINUTES = 0.5

let running: Promise<void> | null = null

const badge = createBadgeDisplay({
  loadBlank: async () => badgeBlank(await loadSettings()),
  loadLastBadge: async () => (await loadBackgroundState()).badge,
  setBadge,
})

/**
 * Points the toolbar icon at the stored surface, one application at a time: a start-up read that
 * raced a page's switch is followed by the switch's own, so the last stored choice is the one set.
 */
const entryQueue = serial()
const applyStoredEntry = () =>
  entryQueue(async () => {
    const surface = await loadEntrySurface()
    if (surface) await applyEntrySurface(surface)
  }).catch((error: unknown) =>
    console.error('[tickside] could not point the toolbar icon at its surface', error),
  )

/** The toolbar icon follows work mode (a plain prompt while it is on), one switch at a time. */
const iconQueue = serial()
const applyWorkIcon = () =>
  iconQueue(async () => setWorkIcon((await loadSettings()).workMode)).catch((error: unknown) =>
    console.error('[tickside] could not set the toolbar icon', error),
  )

const toggleWorkMode = createWorkModeToggle(
  async () => (await loadSettings()).workMode,
  async (workMode) => {
    const settings = await loadSettings()
    await saveSettings({ ...settings, workMode }, settings)
  },
)

/** Payouts for holding alerts: one Yahoo request per instrument, once a day (`refreshDividends`). */
const fetchDividends: FetchDividends = async (ids) => {
  const results = await Promise.all(
    ids.map(async (id) => {
      const part = (await fetchFundamentals(id, ['dividends'])).dividends
      if (!part?.ok) return [id, undefined] as const
      const payouts = part.value.payouts.map(({ cash, stock }) => ({
        cash: cash && { amount: cash.amount, exDate: cash.exDate, payDate: cash.payDate },
        stock,
      }))
      return [id, payouts] as const
    }),
  )
  return Object.fromEntries(results.filter(([, payouts]) => payouts !== undefined))
}

/** Daily bars with their price adjustments, once a trading day (`refreshHistory`). */
const fetchDaily = createDailyHistory({
  venueOf: listingVenueOf,
  // The lock the pages fill them under: whoever comes second finds them there.
  fill: (venue) =>
    takeTurn(`price-adjustments:${venue}`, { onHandover: () => {} }, () =>
      refreshAdjustments(venue, { store: marketDaysDb, recheck: false }),
    ),
  knows: (venue) => knowsAdjustments(venue, marketDaysDb),
  fetch: (ids, venue, { knownOnly }) =>
    fetchDailyHistories(ids, { venue, store: marketDaysDb, knownOnly }),
})

/** One tick at a time: an alarm that fires while the previous tick still runs is skipped. */
function tick() {
  running ??= runTick({
    now: () => new Date(),
    loadAlerts,
    saveAlerts,
    loadGroups: peekWatchlist,
    loadState: loadBackgroundState,
    saveState: saveBackgroundState,
    loadTrend: async () => (await loadSettings()).trend,
    canReachNasdaq: () => hasHostAccess(NASDAQ_ORIGINS),
    fetchQuotes: async (ids, options) => (await fetchQuoteBatch(ids, undefined, options)).quotes,
    fetchTwHolidays: (year) => fetchTwseHolidays(year),
    fetchBars: { daily: fetchDaily, intraday: (ids) => fetchCandles(ids, '5m') },
    fetchChips: { institutional: fetchInstitutionalSeries, margin: fetchMarginSeries },
    loadHoldings: loadHoldingsOf,
    fetchDividends,
    loadHistory: loadAlertHistory,
    saveHistory: saveAlertHistory,
    clearHistory: clearAlertHistory,
    notify,
    appendLog: appendAlertLog,
    setBadge: badge.show,
  })
    .catch((error: unknown) => console.error('[tickside] background tick failed', error))
    .finally(() => (running = null))
}

export default defineBackground(() => {
  logRequestsInDev()
  void ensureAlarm(TICK, TICK_MINUTES)
  onStartOrInstall(() => void ensureAlarm(TICK, TICK_MINUTES))
  // The toolbar icon opens the surface last switched to (platform/entry-surface.ts).
  void applyStoredEntry()
  onEntrySurfaceChanged(() => void applyStoredEntry())
  // The badge text is lost when the browser restarts; show the last one until the next tick.
  void badge.showLast()
  // Work mode hides or restores it at once rather than at the next tick, and swaps the icon
  // (set again at start-up: a set icon does not outlive the background).
  void applyWorkIcon()
  onSettingsChanged(() => {
    void badge.showLast()
    void applyWorkIcon()
  })
  onCommand(WORK_MODE_COMMAND, () => void toggleWorkMode())
  onAlarm(TICK, tick)

  onNotificationClicked((id) => {
    const target = targetOfNotification(id)
    void (async () => {
      if (target) {
        await setPendingTarget(target)
        await openSidePanel()
      }
      await clearNotification(id)
    })()
  })
})
