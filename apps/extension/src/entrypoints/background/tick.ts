import { appendSample, conditionsApply, dataNeeded, sampleOf } from '@/compute/alert-metrics'
import { evaluateAlerts, type Firing } from '@/compute/alerts'
import { activeMembers, recordFirings, type Alert, type GroupMembers } from '@/domain/alerts'
import { isInstrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { isQuoteWindow, taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { nyseHolidays } from '@tickside/core/domain/us-holidays'
import {
  describeConditions,
  firingDetail,
  formatTargetOf,
  instrumentName,
  targetLabel,
} from '@/features/alerts/text'
import type { Badge } from '@/platform/background-apis'
import type { AlertHistory } from '@/platform/user-data/alert-history-storage'
import type { AlertLogEntry } from '@/platform/user-data/alert-log-storage'
import type { BackgroundState } from '@/platform/user-data/background-state'
import type { PendingTarget } from '@/platform/user-data/navigation-storage'

import { BADGE_IDS, buildBadge } from './badge'
import { refreshHistory, type FetchCandles } from './history'

export interface TickDeps {
  now: () => Date
  loadAlerts: () => Promise<Alert[]>
  saveAlerts: (next: Alert[], previous: Alert[]) => Promise<void>
  /** Watchlist groups, read only when a group-wide alert needs them. */
  loadGroups: () => Promise<GroupMembers[]>
  loadState: () => Promise<BackgroundState>
  saveState: (state: BackgroundState) => Promise<void>
  loadTrend: () => Promise<'red-up' | 'green-up'>
  fetchQuotes: (ids: InstrumentId[]) => Promise<Partial<Record<InstrumentId, Quote>>>
  fetchTwHolidays: (year: number) => Promise<string[]>
  /** Daily or 5-minute bars, for K-line conditions only. */
  fetchCandles: FetchCandles
  loadHistory: () => Promise<AlertHistory>
  saveHistory: (history: AlertHistory) => Promise<void>
  clearHistory: () => Promise<void>
  notify: (id: string, title: string, message: string) => Promise<void>
  appendLog: (entries: AlertLogEntry[], now: number) => Promise<void>
  setBadge: (badge: Badge) => Promise<void>
}

const HOLIDAY_MAX_AGE_MS = 7 * 24 * 60 * 60_000
/** Instruments listed by name in a notification about several; the rest are counted. */
const NAMES_IN_NOTIFICATION = 4

/**
 * Notification ids carry where a click should go: `alert|<alert>|<instrument>` for one
 * instrument, `alert|<alert>|*` for several (opens the alerts page).
 */
export const notificationId = (alertId: string, instrument: InstrumentId | null) =>
  `alert|${alertId}|${instrument ?? '*'}`

export function targetOfNotification(id: string): PendingTarget | null {
  const [prefix, , target] = id.split('|')
  if (prefix !== 'alert' || !target) return null
  if (target === '*') return 'alerts'
  return isInstrumentId(target) ? target : null
}

async function holidayCalendar(deps: TickDeps, state: BackgroundState, now: Date) {
  const year = Number(taipeiDate(now).slice(0, 4))
  let holidays = state.holidays
  if (!holidays || now.getTime() - holidays.fetchedAt > HOLIDAY_MAX_AGE_MS) {
    try {
      const [current, next] = await Promise.all([
        deps.fetchTwHolidays(year),
        deps.fetchTwHolidays(year + 1).catch(() => []),
      ])
      holidays = { fetchedAt: now.getTime(), dates: [...current, ...next] }
    } catch {
      // Keep the stale list (or none: every weekday then counts as a trading day).
    }
  }
  return holidays
}

/** Instruments each alert checks now: active members its conditions apply to. */
function membersByAlert(alerts: readonly Alert[], groups: readonly GroupMembers[]) {
  return new Map(
    alerts.map((alert) => [
      alert.id,
      activeMembers(alert, groups).filter((id) => conditionsApply(alert.conditions, id)),
    ]),
  )
}

/**
 * One background check (ADR 0009, docs/plans/alerts-v2.md): quotes for what active alerts watch
 * and for the badge, but only for markets that can move right now; evaluates every alert ×
 * instrument; notifies (one notification per alert per check), logs and records what fired;
 * refreshes the badge. Returns early, without network, when nothing is in session.
 */
export async function runTick(deps: TickDeps): Promise<void> {
  const now = deps.now()
  const at = now.getTime()
  const [alerts, state] = await Promise.all([deps.loadAlerts(), deps.loadState()])
  const needsGroups = alerts.some((alert) => alert.enabled && alert.target.kind === 'group')
  const groups = needsGroups ? await deps.loadGroups() : []
  const members = membersByAlert(alerts, groups)
  const watched = new Set([...members.values()].flat())

  const holidays = await holidayCalendar(deps, state, now)
  const tw: HolidayCalendar = new Set(holidays?.dates ?? [])
  const year = now.getUTCFullYear()
  const calendars: Record<string, HolidayCalendar> = {
    tse: tw,
    otc: tw,
    fut: tw,
    us: new Set([...nyseHolidays(year), ...nyseHolidays(year + 1)]),
  }

  const wanted = new Set<InstrumentId>([...watched, ...BADGE_IDS])
  const live = [...wanted].filter((id) => isQuoteWindow(venueOf(id), now, calendars[venueOf(id)]))
  // Never shown a badge yet (fresh install after the close): fetch its quotes once anyway.
  if (state.badge === null) live.push(...BADGE_IDS.filter((id) => !live.includes(id)))
  if (live.length === 0) {
    if (holidays !== state.holidays) await deps.saveState({ ...state, holidays })
    return
  }
  // (Candle history stays stored outside the session; it is refreshed by market day.)

  const quotes = await deps.fetchQuotes(live)
  const kLine = await candleHistory(deps, state, alerts, members, new Set(live), now)
  const { firings, held } = evaluateAlerts({
    alerts,
    members,
    quotes,
    samples: state.samples,
    held: new Set(state.held),
    now: at,
    daily: dataOf(kLine.daily),
    intraday: dataOf(kLine.intraday),
  })

  if (firings.length > 0) {
    await notifyFirings(deps, firings, groups)
    await deps.appendLog(
      firings.map((firing, i) => ({
        id: `${at.toString(36)}-${i}`,
        alertId: firing.alert.id,
        instrumentId: firing.instrumentId,
        at,
        name: instrumentName(firing.instrumentId, firing.quote.name),
        condition: describeConditions(firing.alert.conditions, firing.instrumentId),
        detail: firingDetail(firing),
      })),
      at,
    )
    // Re-read so an alert edited in a page since the start of this tick is not overwritten.
    const latest = await deps.loadAlerts()
    const fired = firings.map((firing) => ({
      alertId: firing.alert.id,
      instrumentId: firing.instrumentId,
    }))
    await deps.saveAlerts(recordFirings(latest, fired, at), latest)
  }

  // Samples only for instruments an alert still watches.
  const samples: BackgroundState['samples'] = {}
  for (const id of watched) {
    const quote = quotes[id]
    const history = state.samples[id] ?? []
    const next = quote ? appendSample(id, history, sampleOf(quote, at)) : history
    if (next.length > 0) samples[id] = next
  }

  const badge = buildBadge(quotes, await deps.loadTrend())
  if (badge) await deps.setBadge(badge)
  await deps.saveState({
    samples,
    held: [...held],
    holidays,
    badge: badge ?? state.badge,
    history: hasHistory(kLine),
  })
}

const dataOf = <T>(entries: Partial<Record<InstrumentId, { data: T | null }>>) =>
  Object.fromEntries(
    Object.entries(entries).map(([id, entry]) => [id, entry?.data ?? null]),
  ) as Partial<Record<InstrumentId, T | null>>

const hasHistory = (history: AlertHistory) =>
  Object.keys(history.daily).length > 0 || Object.keys(history.intraday).length > 0

/**
 * Candle history for the K-line conditions of active alerts, fetched once a trading day per
 * instrument while its market is open (`refreshHistory`); a missing quote does not drop it.
 * Nothing is read, fetched or kept without such an alert; the stored history is removed once the
 * last one is gone.
 */
async function candleHistory(
  deps: TickDeps,
  state: BackgroundState,
  alerts: readonly Alert[],
  members: ReadonlyMap<string, readonly InstrumentId[]>,
  live: ReadonlySet<InstrumentId>,
  now: Date,
): Promise<AlertHistory> {
  const daily = new Set<InstrumentId>()
  const intraday = new Set<InstrumentId>()
  for (const alert of alerts) {
    const needed = dataNeeded(alert.conditions)
    if (needed.size === 0) continue
    for (const id of members.get(alert.id) ?? []) {
      if (needed.has('daily')) daily.add(id)
      if (needed.has('intraday')) intraday.add(id)
    }
  }
  const empty: AlertHistory = { daily: {}, intraday: {} }
  if (daily.size === 0 && intraday.size === 0) {
    if (state.history) await deps.clearHistory()
    return empty
  }
  const stored = state.history ? await deps.loadHistory() : empty
  const { history: refreshed, changed } = await refreshHistory(
    stored,
    { daily: [...daily], intraday: [...intraday] },
    live,
    now,
    deps.fetchCandles,
  )
  if (changed) await deps.saveHistory(refreshed)
  return refreshed
}

async function notifyFirings(deps: TickDeps, firings: readonly Firing[], groups: GroupMembers[]) {
  const byAlert = Map.groupBy(firings, (firing) => firing.alert.id)
  for (const [alertId, mine] of byAlert) {
    const alert = mine[0]!.alert
    if (mine.length === 1) {
      const firing = mine[0]!
      await deps.notify(
        notificationId(alertId, firing.instrumentId),
        instrumentName(firing.instrumentId, firing.quote.name),
        `${describeConditions(alert.conditions, firing.instrumentId)}：${firingDetail(firing)}`,
      )
      continue
    }
    const ids = mine.map((firing) => firing.instrumentId)
    const names = new Map(mine.map((firing) => [firing.instrumentId, firing.quote.name]))
    const nameOf = (id: InstrumentId) => instrumentName(id, names.get(id))
    const listed = ids.slice(0, NAMES_IN_NOTIFICATION).map(nameOf).join('、')
    const more = ids.length > NAMES_IN_NOTIFICATION ? ` 等 ${ids.length} 檔` : ''
    await deps.notify(
      notificationId(alertId, null),
      `${targetLabel(alert, groups, nameOf)}：${ids.length} 檔符合`,
      `${describeConditions(alert.conditions, formatTargetOf(alert, ids))}：${listed}${more}`,
    )
  }
}
