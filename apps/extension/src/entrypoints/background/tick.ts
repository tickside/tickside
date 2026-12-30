import {
  appendSample,
  conditionsApply,
  conditionsExtendable,
  dataNeeded,
  hasExtendedHours,
  needsHolding,
  sampleOf,
  type MetricData,
  type PositionInput,
} from '@/compute/alert-metrics'
import { isPostClose } from '@/compute/alert-combine'
import { evaluateAlerts, evaluatePostClose, type Firing } from '@/compute/alerts'
import { activeMembers, recordFirings, type Alert, type GroupMembers } from '@/domain/alerts'
import type { HoldingsState } from '@/domain/holdings'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import { isInstrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  inPreOpenAuction,
  isQuoteWindow,
  MARKETS,
  taipeiDate,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import { previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import type { Quote } from '@tickside/core/domain/quote'
import { nyseHolidays } from '@tickside/core/domain/us-holidays'
import {
  describeConditions,
  firingDetail,
  formatTargetOf,
  instrumentName,
  postCloseLabel,
  targetLabel,
} from '@/features/alerts/text'
import type { Badge } from '@/platform/background-apis'
import {
  EMPTY_ALERT_HISTORY,
  type AlertHistory,
  type StoredDividends,
} from '@/platform/user-data/alert-history-storage'
import type { AlertLogEntry } from '@/platform/user-data/alert-log-storage'
import type { BackgroundState } from '@/platform/user-data/background-state'
import type { PendingTarget } from '@/platform/user-data/navigation-storage'

import { BADGE_IDS, buildBadge } from './badge'
import {
  chipsWanted,
  CHIPS_POLL_MS,
  refreshChips,
  refreshDividends,
  refreshHistory,
  type ChipFetchers,
  type HistoryFetchers,
  type FetchDividends,
} from './history'

export interface TickDeps {
  now: () => Date
  loadAlerts: () => Promise<Alert[]>
  saveAlerts: (next: Alert[], previous: Alert[]) => Promise<void>
  /** Watchlist groups, read only when a group-wide alert needs them. */
  loadGroups: () => Promise<GroupMembers[]>
  loadState: () => Promise<BackgroundState>
  saveState: (state: BackgroundState) => Promise<void>
  loadTrend: () => Promise<'red-up' | 'green-up'>
  /**
   * With `extendedHours`, US quotes outside the regular session carry their last extended trade
   * when Nasdaq can be reached (the optional permission, ADR 0016).
   */
  /** Whether the optional Nasdaq permission is held; asked only when an alert needs it. */
  canReachNasdaq: () => Promise<boolean>
  fetchQuotes: (
    ids: InstrumentId[],
    options?: { extendedHours?: boolean },
  ) => Promise<Partial<Record<InstrumentId, Quote>>>
  fetchTwHolidays: (year: number) => Promise<string[]>
  /** Daily and 5-minute bars, for K-line conditions only. */
  fetchBars: HistoryFetchers
  /** Recent chip series, for post-close alert conditions only. */
  fetchChips: ChipFetchers
  /** The user's holdings of these instruments, read only for holding conditions (ADR 0020). */
  loadHoldings: (ids: readonly InstrumentId[]) => Promise<HoldingsState>
  /** Companies' payouts, for holding conditions only (stock dividends add shares). */
  fetchDividends: FetchDividends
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

/** US stocks an active alert including extended hours checks (price and change conditions only). */
function extendedWatch(
  alerts: readonly Alert[],
  members: ReadonlyMap<string, readonly InstrumentId[]>,
): InstrumentId[] {
  const ids = alerts
    .filter((alert) => alert.extendedHours && conditionsExtendable(alert.conditions))
    .flatMap((alert) => (members.get(alert.id) ?? []).filter(hasExtendedHours))
  return [...new Set(ids)]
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
 * refreshes the badge. Post-close (chip) alerts are judged apart, every 20 minutes at any hour,
 * when their data has a new day. Returns early, without network, when nothing is in session
 * and no chip check is due.
 */
export async function runTick(deps: TickDeps): Promise<void> {
  const now = deps.now()
  const at = now.getTime()
  const [alerts, state] = await Promise.all([deps.loadAlerts(), deps.loadState()])
  const needsGroups = alerts.some((alert) => alert.enabled && alert.target.kind === 'group')
  const groups = needsGroups ? await deps.loadGroups() : []
  const members = membersByAlert(alerts, groups)
  // Quotes only for what alerts judge during the session.
  const watched = new Set(
    alerts
      .filter((alert) => !isPostClose(alert.conditions))
      .flatMap((a) => members.get(a.id) ?? []),
  )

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
  // US stocks that only an alert including extended hours watches now (ADR 0016). Without
  // access to Nasdaq there is nothing to judge them on, so they are not fetched at all.
  const extendedCandidates = isQuoteWindow('us', now, calendars.us, { extended: true })
    ? extendedWatch(alerts, members).filter((id) => !live.includes(id))
    : []
  const extendedOnly = new Set(
    extendedCandidates.length > 0 && (await deps.canReachNasdaq()) ? extendedCandidates : [],
  )

  const store = historyStore(deps, state, alertNeeds(alerts, members))

  if (live.length === 0 && extendedOnly.size === 0) {
    const post = await postClose(deps, state, store, alerts, members, new Set(state.held), now, tw)
    if (post.firings.length > 0) await deliver(deps, post.firings, groups, at)
    await store.finish()
    const history = store.has()
    if (holidays !== state.holidays || post.checked || history !== state.history) {
      await deps.saveState({
        ...state,
        holidays,
        held: [...post.held],
        chipsCheckedAt: post.checkedAt,
        judged: post.judged,
        chipsAlerts: post.signature,
        history,
      })
    }
    return
  }

  const fetched = await deps.fetchQuotes(
    [...live, ...extendedOnly],
    extendedOnly.size > 0 ? { extendedHours: true } : undefined,
  )
  // Pre-open auction quotes carry trial prices, not trades: they feed the badge but no alert or
  // sample until the session opens (regression 2026-12-10, 00632R at 08:30).
  const quotes: typeof fetched = {}
  const newDay = new Set<InstrumentId>()
  for (const quote of Object.values(fetched)) {
    if (!quote) continue
    const venue = venueOf(quote.id)
    if (inPreOpenAuction(MARKETS[venue], now, calendars[venue])) newDay.add(quote.id)
    else quotes[quote.id] = quote
  }
  // K lines and samples are the regular session's: an extended check adds neither.
  const kLine = await store.candles(new Set(live), now)
  const positions = await positionsFor(deps, store, alerts, members, new Set(live), now)
  const { firings, held } = evaluateAlerts({
    alerts,
    members,
    quotes,
    samples: state.samples,
    held: new Set(state.held),
    extendedOnly,
    newDay,
    now: at,
    daily: dataOf(kLine.daily),
    intraday: dataOf(kLine.intraday),
    positions,
  })
  if (firings.length > 0) await deliver(deps, firings, groups, at, fetched)

  // Samples only for instruments an alert still watches.
  const samples: BackgroundState['samples'] = {}
  for (const id of watched) {
    const quote = extendedOnly.has(id) ? undefined : quotes[id]
    const history = state.samples[id] ?? []
    const next = quote ? appendSample(id, history, sampleOf(quote, at)) : history
    if (next.length > 0) samples[id] = next
  }

  const badge = buildBadge(fetched, await deps.loadTrend())
  if (badge) await deps.setBadge(badge)

  // Post-close alerts last: a long first fetch of their data does not hold up the session's.
  const post = await postClose(deps, state, store, alerts, members, held, now, tw)
  if (post.firings.length > 0) await deliver(deps, post.firings, groups, at, fetched)
  await store.finish()
  await deps.saveState({
    samples,
    held: [...post.held],
    holidays,
    badge: badge ?? state.badge,
    history: store.has(),
    chipsCheckedAt: post.checkedAt,
    judged: post.judged,
    chipsAlerts: post.signature,
  })
}

/**
 * Names come with quotes, which post-close alerts are judged without: ask for those missing. A
 * failure costs the names, never the notification.
 */
async function namesOf(
  deps: TickDeps,
  firings: readonly Firing[],
  fetched: Partial<Record<InstrumentId, Quote>>,
) {
  const names = new Map(
    Object.values(fetched).flatMap((quote) => (quote ? [[quote.id, quote.name]] : [])),
  )
  // A notification about several is titled by its alert's first two instruments, fired or not.
  const wanted = [...Map.groupBy(firings, (firing) => firing.alert).entries()].flatMap(
    ([{ target }, mine]) => [
      ...mine.map((firing) => firing.instrumentId),
      ...(mine.length > 1 && target.kind === 'instruments' ? target.ids.slice(0, 2) : []),
    ],
  )
  const missing = [...new Set(wanted)].filter((id) => !names.has(id))
  if (missing.length > 0) {
    const quotes = await deps.fetchQuotes(missing).catch(() => ({}))
    for (const quote of Object.values<Quote | undefined>(quotes)) {
      if (quote) names.set(quote.id, quote.name)
    }
  }
  return (id: InstrumentId) => instrumentName(id, names.get(id))
}

/** Notifies, logs and records firings (one notification per alert). */
async function deliver(
  deps: TickDeps,
  firings: readonly Firing[],
  groups: GroupMembers[],
  at: number,
  fetched: Partial<Record<InstrumentId, Quote>> = {},
) {
  const nameOf = await namesOf(deps, firings, fetched)
  await notifyFirings(deps, firings, groups, nameOf)
  await deps.appendLog(
    firings.map((firing, i) => ({
      id: `${at.toString(36)}-${firing.dataDate ? 'p' : ''}${i}`,
      alertId: firing.alert.id,
      instrumentId: firing.instrumentId,
      at,
      name: nameOf(firing.instrumentId),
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

const dataOf = <T>(entries: Partial<Record<InstrumentId, { data: T | null }>>) =>
  Object.fromEntries(
    Object.entries(entries).map(([id, entry]) => [id, entry?.data ?? null]),
  ) as Partial<Record<InstrumentId, T | null>>

const hasHistory = (history: AlertHistory) =>
  Object.values(history).some((level) => Object.keys(level).length > 0)

type Needs = Record<MetricData, InstrumentId[]>
const LEVELS: readonly MetricData[] = ['daily', 'intraday', 'institutional', 'margin', 'dividends']

/** The instruments each history level is needed for, by the conditions of active alerts. */
function alertNeeds(
  alerts: readonly Alert[],
  members: ReadonlyMap<string, readonly InstrumentId[]>,
): Needs {
  const sets: Record<MetricData, Set<InstrumentId>> = {
    daily: new Set(),
    intraday: new Set(),
    institutional: new Set(),
    margin: new Set(),
    dividends: new Set(),
  }
  for (const alert of alerts) {
    for (const level of dataNeeded(alert.conditions)) {
      for (const id of members.get(alert.id) ?? []) sets[level].add(id)
    }
  }
  return {
    daily: [...sets.daily],
    intraday: [...sets.intraday],
    institutional: [...sets.institutional],
    margin: [...sets.margin],
    dividends: [...sets.dividends],
  }
}

/** Core's payout shape from the stored parts (what `replayPosition` reads of it). */
const payoutsOf = (stored: StoredDividends): DividendPayout[] =>
  stored.map(({ cash, stock }) => ({
    fiscalYear: '',
    period: '',
    upcoming: false,
    cash: cash && { ...cash, recoveryDays: null, recoveryExpired: false },
    stock,
    previousClose: null,
    cashYield: null,
  }))

/**
 * The positions holding conditions judge, for instruments in session: the holdings read from
 * sync, with the payouts fetched once a day. Nothing is read without such an alert.
 */
async function positionsFor(
  deps: TickDeps,
  store: ReturnType<typeof historyStore>,
  alerts: readonly Alert[],
  members: ReadonlyMap<string, readonly InstrumentId[]>,
  live: ReadonlySet<InstrumentId>,
  now: Date,
): Promise<Partial<Record<InstrumentId, PositionInput | null>> | undefined> {
  const ids = [
    ...new Set(
      alerts
        .filter((alert) => needsHolding(alert.conditions))
        .flatMap((alert) => members.get(alert.id) ?? [])
        .filter((id) => live.has(id)),
    ),
  ]
  if (ids.length === 0) return undefined
  const holdings = await deps.loadHoldings(ids)
  // Payouts only for what is actually held: a group alert's other members cost nothing.
  const held = holdings.holdings.filter((h) => ids.includes(h.id)).map((h) => h.id)
  const history = await store.dividends(held, now)
  const { fees, cashDividends } = holdings.settings
  return Object.fromEntries(
    ids.map((id) => {
      const holding = holdings.holdings.find((h) => h.id === id)
      const stored = history.dividends[id]?.data
      const position: PositionInput | null = holding
        ? {
            trades: holding.trades,
            fees,
            cashDividends,
            payouts: stored ? payoutsOf(stored) : null,
          }
        : null
      return [id, position]
    }),
  )
}

/**
 * The stored history for K-line and chip alerts, read at most once a tick and only when needed,
 * written once at the end if anything changed. Nothing is read, fetched or kept without such
 * alerts; the stored copy is removed once the last one is gone.
 */
function historyStore(deps: TickDeps, state: BackgroundState, needs: Needs) {
  const none = Object.values(needs).every((ids) => ids.length === 0)
  let current: AlertHistory | null = null
  let changed = false
  const load = async () =>
    (current ??= state.history ? await deps.loadHistory() : EMPTY_ALERT_HISTORY)
  return {
    needs,
    load,
    update(next: { history: AlertHistory; changed: boolean }) {
      current = next.history
      changed ||= next.changed
      return next.history
    },
    /** Candle history, fetched once a trading day per instrument while its market is open. */
    async candles(live: ReadonlySet<InstrumentId>, now: Date): Promise<AlertHistory> {
      if (needs.daily.length === 0 && needs.intraday.length === 0) return EMPTY_ALERT_HISTORY
      const result = await refreshHistory(
        await load(),
        { daily: needs.daily, intraday: needs.intraday },
        live,
        now,
        deps.fetchBars,
      )
      return this.update(result)
    },
    /**
     * Payouts for holding alerts, fetched once a day per instrument held; entries of others are
     * dropped.
     */
    async dividends(held: readonly InstrumentId[], now: Date): Promise<AlertHistory> {
      if (needs.dividends.length === 0) return EMPTY_ALERT_HISTORY
      return this.update(await refreshDividends(await load(), held, now, deps.fetchDividends))
    },
    has: () => !none && (current ? hasHistory(current) : state.history),
    async finish() {
      // Levels no alert needs any more (the last K-line or chip alert of several kinds gone).
      if (current) {
        for (const level of LEVELS) {
          if (needs[level].length === 0 && Object.keys(current[level]).length > 0) {
            current = { ...current, [level]: {} }
            changed = true
          }
        }
      }
      if (none) {
        if (state.history) await deps.clearHistory()
      } else if (changed && current) {
        await deps.saveHistory(current)
      }
    },
  }
}

/**
 * Post-close alerts (chip conditions): every {@link CHIPS_POLL_MS}, brings their data up to date
 * and judges each pair on a new data date (`evaluatePostClose`). When the request budget ran out,
 * the next tick goes on instead of waiting 20 minutes.
 */
async function postClose(
  deps: TickDeps,
  state: BackgroundState,
  store: ReturnType<typeof historyStore>,
  alerts: readonly Alert[],
  members: ReadonlyMap<string, readonly InstrumentId[]>,
  held: ReadonlySet<string>,
  now: Date,
  holidays: HolidayCalendar,
) {
  const at = now.getTime()
  const signature = JSON.stringify(
    alerts
      .filter((alert) => isPostClose(alert.conditions))
      .map((alert) => [alert.id, alert.conditions, members.get(alert.id)]),
  )
  const idle = {
    firings: [] as Firing[],
    judged: state.judged,
    held: new Set(held),
    checkedAt: state.chipsCheckedAt,
    signature: state.chipsAlerts,
    checked: false,
  }
  const { institutional, margin } = store.needs
  if (institutional.length === 0 && margin.length === 0) {
    return { ...idle, judged: {}, signature: '', checked: Object.keys(state.judged).length > 0 }
  }
  // Every 20 minutes, and at once when a post-close alert is added or edited.
  if (at - state.chipsCheckedAt < CHIPS_POLL_MS && signature === state.chipsAlerts) return idle
  const refreshed = await refreshChips(
    await store.load(),
    { institutional, margin },
    now,
    holidays,
    deps.fetchChips,
  )
  const history = store.update(refreshed)
  const result = evaluatePostClose({
    alerts,
    members,
    institutional: dataOf(history.institutional),
    margin: dataOf(history.margin),
    judged: state.judged,
    held,
    since: previousTaiwanTradingDate(chipsWanted(now, holidays), holidays),
    now: at,
  })
  return {
    ...result,
    checkedAt: refreshed.more ? state.chipsCheckedAt : at,
    signature,
    checked: true,
  }
}

async function notifyFirings(
  deps: TickDeps,
  firings: readonly Firing[],
  groups: GroupMembers[],
  nameOf: (id: InstrumentId) => string,
) {
  const byAlert = Map.groupBy(firings, (firing) => firing.alert.id)
  for (const [alertId, mine] of byAlert) {
    const alert = mine[0]!.alert
    if (mine.length === 1) {
      const firing = mine[0]!
      await deps.notify(
        notificationId(alertId, firing.instrumentId),
        nameOf(firing.instrumentId),
        `${describeConditions(alert.conditions, firing.instrumentId)}：${firingDetail(firing)}`,
      )
      continue
    }
    const ids = mine.map((firing) => firing.instrumentId)
    const listed = ids.slice(0, NAMES_IN_NOTIFICATION).map(nameOf).join('、')
    // Post-close: the data date, when they share one (a lagging stock may have the day before).
    const dates = new Set(mine.map((firing) => firing.dataDate))
    const only = dates.size === 1 ? mine[0]!.dataDate : undefined
    const when = mine[0]!.dataDate ? `（${only ? postCloseLabel(only) : '盤後'}）` : ''
    const more = ids.length > NAMES_IN_NOTIFICATION ? ` 等 ${ids.length} 檔` : ''
    await deps.notify(
      notificationId(alertId, null),
      `${targetLabel(alert, groups, nameOf)}：${ids.length} 檔符合`,
      `${describeConditions(alert.conditions, formatTargetOf(alert, ids))}${when}：${listed}${more}`,
    )
  }
}
