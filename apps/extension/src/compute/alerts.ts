import type { Alert } from '@/domain/alerts'
import type { IntradayProfile } from '@tickside/core/compute/intraday-profile'
import type { DailyHistory, Series } from '@tickside/core/compute/stock-features/history'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketDate } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'

import {
  conditionHolds,
  conditionsExtendable,
  extendedSessionQuote,
  hasExtendedHours,
  historyFor,
  metricValue,
  postCloseDate,
  type MetricContext,
  type MetricValue,
  type PositionInput,
  type Sample,
} from './alert-metrics'
import { isPostClose } from './alert-combine'

/** Key of an (alert, instrument) pair in per-target state. */
export const pairKey = (alertId: string, id: InstrumentId) => `${alertId}|${id}`

/**
 * Whether a target whose conditions hold now should notify, by the alert's repeat mode
 * (domain/alerts.ts `AlertRepeat`). `wasHeld` is whether they held on the previous check. `daily`
 * counts trading days (`marketDate`): a futures night session or a US overnight session belongs
 * to the next one, so it does not notify again for the day it opens.
 */
export function shouldNotify(
  alert: Pick<Alert, 'repeat' | 'cooldownMinutes' | 'fired'>,
  id: InstrumentId,
  wasHeld: boolean,
  now: number,
): boolean {
  const last = alert.fired[id]
  switch (alert.repeat) {
    case 'once':
      return last === undefined
    case 'daily': {
      if (last === undefined) return true
      const venue = venueOf(id)
      return marketDate(venue, new Date(last)) !== marketDate(venue, new Date(now))
    }
    case 'rearm':
      return !wasHeld && (last === undefined || now - last >= alert.cooldownMinutes * 60_000)
    default:
      return false
  }
}

export interface Firing {
  alert: Alert
  instrumentId: InstrumentId
  /** `null` for post-close alerts, judged outside the session. */
  quote: Quote | null
  /** Each condition's value at the time, in order. */
  values: MetricValue[]
  /** Post-close alerts: the trading date of the data that was judged. */
  dataDate?: string
  /** Judged on a US extended-hours trade: its session (盤前, 盤後, 夜間). */
  session?: string
}

export interface EvaluationInput {
  alerts: readonly Alert[]
  /** Instruments each alert checks now (`activeMembers`), by alert id. */
  members: ReadonlyMap<string, readonly InstrumentId[]>
  quotes: Partial<Record<InstrumentId, Quote>>
  /** Samples from earlier checks, by instrument. */
  samples: Partial<Record<InstrumentId, readonly Sample[]>>
  /** Pairs (`pairKey`) whose conditions held on their last check. */
  held: ReadonlySet<string>
  /**
   * US stocks whose regular session is closed but whose extended hours are open (ADR 0016): only
   * alerts that include those sessions check them, on the extended trade.
   */
  extendedOnly?: ReadonlySet<InstrumentId>
  /**
   * Instruments in their market's pre-open auction: not judged (their prices are trials), and a
   * new trading day is about to start, so session alerts' held state for them ends here; a
   * `rearm` alert that held at yesterday's close can notify again on today's move. Post-close
   * pairs, judged per data date, keep theirs.
   */
  newDay?: ReadonlySet<InstrumentId>
  now: number
  /** Daily bars and intraday profiles by instrument, for K-line conditions (absent: none hold). */
  daily?: Partial<Record<InstrumentId, DailyHistory | null>>
  intraday?: Partial<Record<InstrumentId, IntradayProfile | null>>
  /** The user's positions, for holding conditions (absent or `null`: none hold). */
  positions?: Partial<Record<InstrumentId, PositionInput | null>>
}

/**
 * One check over every alert and target with a quote. Returns what notifies now and the pairs
 * that hold, to remember for `rearm`. Pairs not checked this time (no quote, market closed) keep
 * their previous state.
 */
export function evaluateAlerts(input: EvaluationInput): { firings: Firing[]; held: Set<string> } {
  const { alerts, members, quotes, samples, now } = input
  const firings: Firing[] = []
  const held = new Set<string>()
  const live = new Set<string>(alerts.map((alert) => alert.id))
  const checked = new Set<string>()

  for (const alert of alerts) {
    // Post-close alerts are judged once per data date (`evaluatePostClose`), not every check.
    if (isPostClose(alert.conditions)) continue
    const extendable = alert.extendedHours === true && conditionsExtendable(alert.conditions)
    for (const id of members.get(alert.id) ?? []) {
      const regular = quotes[id]
      if (!regular) continue
      // Outside the regular session only an alert including extended hours checks a US stock,
      // on its last extended trade; without one (no access, no trade yet) it is not checked.
      const extended = input.extendedOnly?.has(id) === true
      const quote = extended ? (extendable ? extendedSessionQuote(regular, now) : null) : regular
      if (!quote) continue
      // A quote left from an earlier trading day (before the open) is no bar of today's.
      const today = marketDate(venueOf(id), new Date(now))
      const current =
        !extended && quote.time > 0 && marketDate(venueOf(id), new Date(quote.time)) === today
      // From 09:25 New York until Yahoo's first trade of the day (about 09:45) the regular quote
      // is still yesterday's close: an alert including extended hours, judged on the pre-market
      // until then, waits for today's rather than reading the old close as a change of state.
      if (!extended && extendable && hasExtendedHours(id) && !current) continue
      const key = pairKey(alert.id, id)
      checked.add(key)
      const context = {
        quote,
        history: extended ? [] : historyFor(id, samples[id] ?? [], now),
        now,
        daily: current ? (input.daily?.[id] ?? null) : null,
        intraday: current ? (input.intraday?.[id] ?? null) : null,
        position: input.positions?.[id] ?? null,
      }
      const holds = alert.conditions.every((condition) => conditionHolds(condition, context))
      if (!holds) continue
      held.add(key)
      if (shouldNotify(alert, id, input.held.has(key), now)) {
        firings.push({
          alert,
          instrumentId: id,
          quote,
          values: alert.conditions.map((condition) => metricValue(condition, context)),
          ...(extended && regular.extended ? { session: regular.extended.session } : {}),
        })
      }
    }
  }
  // A new trading day ends session alerts' held state (see `newDay`).
  const ended = new Set<string>()
  for (const alert of alerts) {
    if (isPostClose(alert.conditions)) continue
    for (const id of members.get(alert.id) ?? []) {
      if (input.newDay?.has(id)) ended.add(pairKey(alert.id, id))
    }
  }
  for (const key of input.held) {
    if (!checked.has(key) && !ended.has(key) && live.has(key.split('|')[0]!)) held.add(key)
  }
  return { firings, held }
}

export interface PostCloseInput {
  alerts: readonly Alert[]
  members: ReadonlyMap<string, readonly InstrumentId[]>
  institutional: Partial<Record<InstrumentId, Series<'institutional'> | null>>
  margin: Partial<Record<InstrumentId, Series<'margin'> | null>>
  /** What each pair (`pairKey`) was last judged on (`judgedMark`). */
  judged: Readonly<Record<string, string>>
  /** Pairs whose conditions held on the data date they were last judged on. */
  held: ReadonlySet<string>
  /** Data older than this trading date is marked judged without notifying (a stale copy). */
  since: string
  now: number
}

/**
 * What a pair was judged on: the data date and the conditions, so editing an alert judges the
 * current data again while re-enabling or unmuting it does not.
 */
export const judgedMark = (date: string, alert: Pick<Alert, 'conditions'>) =>
  `${date}|${JSON.stringify(alert.conditions)}`

/**
 * Post-close alerts (chip conditions, docs/plans/alerts-v2.md D): each alert × instrument is
 * judged once per data date, on the latest data; an alert using both chip levels waits until
 * both have the same latest date. Repeat modes count data dates, not hours: `once` notifies the
 * first time, `daily` on every date the conditions hold, `rearm` on a date they hold after one
 * they did not. Returns what notifies, the marks of existing alerts (kept while an alert is
 * disabled or muted, so turning it back on does not notify the same date again) and the pairs
 * that held.
 */
export function evaluatePostClose(input: PostCloseInput): {
  firings: Firing[]
  judged: Record<string, string>
  held: Set<string>
} {
  const firings: Firing[] = []
  const existing = new Set(input.alerts.map((alert) => alert.id))
  const judged: Record<string, string> = {}
  for (const [key, mark] of Object.entries(input.judged)) {
    if (existing.has(key.split('|')[0]!)) judged[key] = mark
  }
  // Pairs of deleted alerts go; the rest (session alerts' pairs too) pass through.
  const held = new Set([...input.held].filter((key) => existing.has(key.split('|')[0]!)))
  for (const alert of input.alerts) {
    if (!isPostClose(alert.conditions)) continue
    for (const id of input.members.get(alert.id) ?? []) {
      const key = pairKey(alert.id, id)
      const context: MetricContext = {
        id,
        quote: null,
        history: [],
        now: input.now,
        institutional: input.institutional[id] ?? null,
        margin: input.margin[id] ?? null,
      }
      // Every level on the same latest date, or wait for the one behind.
      const dataDate = postCloseDate(alert.conditions, context)
      if (dataDate === null) continue
      const mark = judgedMark(dataDate, alert)
      const previous = judged[key]
      if (previous !== undefined && previous.split('|')[0]! > dataDate) continue
      if (previous === mark) continue
      judged[key] = mark
      if (dataDate < input.since) continue
      const holds = alert.conditions.every((condition) => conditionHolds(condition, context))
      const wasHeld = held.has(key)
      if (holds) held.add(key)
      else held.delete(key)
      const notify =
        holds &&
        (alert.repeat === 'once'
          ? alert.fired[id] === undefined
          : alert.repeat === 'daily' || !wasHeld)
      if (notify) {
        firings.push({
          alert,
          instrumentId: id,
          quote: null,
          values: alert.conditions.map((condition) => metricValue(condition, context)),
          dataDate,
        })
      }
    }
  }
  return { firings, judged, held }
}
