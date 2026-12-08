import type { Alert } from '@/domain/alerts'
import type { DailyBars, IntradayProfile } from '@tickside/core/compute/daily-signals'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { marketDate, marketOf, zonedClock } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'

import {
  conditionHolds,
  historyFor,
  metricValue,
  type MetricValue,
  type Sample,
} from './alert-metrics'

/** Key of an (alert, instrument) pair in per-target state. */
export const pairKey = (alertId: string, id: InstrumentId) => `${alertId}|${id}`

/**
 * Whether a target whose conditions hold now should notify, by the alert's repeat mode
 * (domain/alerts.ts `AlertRepeat`). `wasHeld` is whether they held on the previous check.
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
      const { timeZone } = marketOf(id)
      return zonedClock(new Date(last), timeZone).date !== zonedClock(new Date(now), timeZone).date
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
  quote: Quote
  /** Each condition's value at the time, in order. */
  values: MetricValue[]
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
  now: number
  /** Daily bars and intraday profiles by instrument, for K-line conditions (absent: none hold). */
  daily?: Partial<Record<InstrumentId, DailyBars | null>>
  intraday?: Partial<Record<InstrumentId, IntradayProfile | null>>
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
    for (const id of members.get(alert.id) ?? []) {
      const quote = quotes[id]
      if (!quote) continue
      const key = pairKey(alert.id, id)
      checked.add(key)
      // A quote left from an earlier trading day (before the open) is no bar of today's.
      const today = marketDate(venueOf(id), new Date(now))
      const current = quote.time > 0 && marketDate(venueOf(id), new Date(quote.time)) === today
      const context = {
        quote,
        history: historyFor(id, samples[id] ?? [], now),
        now,
        daily: current ? (input.daily?.[id] ?? null) : null,
        intraday: current ? (input.intraday?.[id] ?? null) : null,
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
        })
      }
    }
  }
  for (const key of input.held) {
    if (!checked.has(key) && live.has(key.split('|')[0]!)) held.add(key)
  }
  return { firings, held }
}
