import { dueAlerts, nextPreviousState } from '@/compute/alerts'
import { describeCondition, markFired, type Alert } from '@/domain/alerts'
import { displayLabel } from '@/domain/directory'
import { isInstrumentId, venueOf, type InstrumentId } from '@/domain/instrument'
import { isQuoteWindow, taipeiDate, type HolidayCalendar } from '@/domain/market'
import type { Quote } from '@/domain/quote'
import { nyseHolidays } from '@/domain/us-holidays'
import type { Badge } from '@/platform/background-apis'
import type { BackgroundState } from '@/platform/user-data/background-state'
import { formatChangeOf, formatPercent, formatPriceOf } from '@/ui/format'

import { BADGE_IDS, buildBadge } from './badge'

export interface TickDeps {
  now: () => Date
  loadAlerts: () => Promise<Alert[]>
  saveAlerts: (alerts: Alert[]) => Promise<void>
  loadState: () => Promise<BackgroundState>
  saveState: (state: BackgroundState) => Promise<void>
  loadTrend: () => Promise<'red-up' | 'green-up'>
  fetchQuotes: (ids: InstrumentId[]) => Promise<Partial<Record<InstrumentId, Quote>>>
  fetchTwHolidays: (year: number) => Promise<string[]>
  notify: (id: string, title: string, message: string) => Promise<void>
  setBadge: (badge: Badge) => Promise<void>
}

const HOLIDAY_MAX_AGE_MS = 7 * 24 * 60 * 60_000

/** Notification ids carry the instrument so a click can open it without another lookup. */
export const notificationId = (alert: Alert) => `alert|${alert.id}|${alert.instrumentId}`
export function instrumentOfNotification(id: string): InstrumentId | null {
  const [prefix, , instrument] = id.split('|')
  return prefix === 'alert' && instrument && isInstrumentId(instrument) ? instrument : null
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

/**
 * One background check (ADR 0009): quotes for armed alerts and the badge, but only for
 * instruments whose market can move right now; fires due alerts once; refreshes the badge.
 * Returns early, without network, when nothing is in session.
 */
export async function runTick(deps: TickDeps): Promise<void> {
  const now = deps.now()
  const [alerts, state] = await Promise.all([deps.loadAlerts(), deps.loadState()])
  const armed = alerts.filter((alert) => alert.firedAt === null)

  const holidays = await holidayCalendar(deps, state, now)
  const tw: HolidayCalendar = new Set(holidays?.dates ?? [])
  const year = now.getUTCFullYear()
  const calendars: Record<string, HolidayCalendar> = {
    tse: tw,
    otc: tw,
    fut: tw,
    us: new Set([...nyseHolidays(year), ...nyseHolidays(year + 1)]),
  }

  const wanted = new Set<InstrumentId>([...armed.map((alert) => alert.instrumentId), ...BADGE_IDS])
  const live = [...wanted].filter((id) => isQuoteWindow(venueOf(id), now, calendars[venueOf(id)]))
  // Never shown a badge yet (fresh install after the close): fetch its quotes once anyway.
  if (state.badge === null) live.push(...BADGE_IDS.filter((id) => !live.includes(id)))
  if (live.length === 0) {
    if (holidays !== state.holidays) await deps.saveState({ ...state, holidays })
    return
  }

  const quotes = await deps.fetchQuotes(live)
  const due = dueAlerts(armed, quotes, state.previous)

  for (const alert of due) {
    const quote = quotes[alert.instrumentId]!
    const label = displayLabel(alert.instrumentId, quote.name)
    const id = alert.instrumentId
    const condition = describeCondition(alert.condition, {
      price: (value) => formatPriceOf(id, value),
      percent: formatPercent,
    })
    const ratio = quote.price === null ? null : quote.price / quote.prevClose - 1
    await deps.notify(
      notificationId(alert),
      `${label.name} ${label.code}`,
      `${condition}：現價 ${formatPriceOf(id, quote.price)}（${formatChangeOf(id, quote.price === null ? null : quote.price - quote.prevClose, quote.prevClose)}，${formatPercent(ratio)}）`,
    )
  }
  if (due.length > 0) {
    // Re-read so an alert edited in a page since the start of this tick is not overwritten.
    const latest = await deps.loadAlerts()
    await deps.saveAlerts(markFired(latest, new Set(due.map((alert) => alert.id)), now.getTime()))
  }

  // Remember limit-up state only for instruments an alert still watches.
  const watched = new Set<string>(armed.map((alert) => alert.instrumentId))
  const previous = Object.fromEntries(
    Object.entries({ ...state.previous, ...nextPreviousState(quotes) }).filter(([id]) =>
      watched.has(id),
    ),
  )
  const badge = buildBadge(quotes, await deps.loadTrend())
  if (badge) await deps.setBadge(badge)
  await deps.saveState({ previous, holidays, badge: badge ?? state.badge })
}
