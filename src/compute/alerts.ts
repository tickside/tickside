import type { Alert, AlertCondition } from '@/domain/alerts'
import type { InstrumentId } from '@/domain/instrument'
import { changeRatio, type Quote } from '@/domain/quote'

/** What the previous check saw for an instrument; needed for "limit up opened". */
export interface PreviousState {
  atLimitUp: boolean
}

export function atLimitUp(quote: Quote): boolean {
  return quote.price !== null && quote.limitUp !== null && quote.price >= quote.limitUp
}

export function atLimitDown(quote: Quote): boolean {
  return quote.price !== null && quote.limitDown !== null && quote.price <= quote.limitDown
}

/** Whether `condition` holds for `quote` now. A quote without a trade yet satisfies nothing. */
export function conditionHolds(
  condition: AlertCondition,
  quote: Quote,
  previous: PreviousState | undefined,
): boolean {
  if (quote.price === null) return false
  switch (condition.kind) {
    case 'price-above':
      return quote.price >= condition.price
    case 'price-below':
      return quote.price <= condition.price
    case 'change-above': {
      const ratio = changeRatio(quote)
      return ratio !== null && ratio >= condition.ratio
    }
    case 'change-below': {
      const ratio = changeRatio(quote)
      return ratio !== null && ratio <= condition.ratio
    }
    case 'limit-up':
      return atLimitUp(quote)
    case 'limit-down':
      return atLimitDown(quote)
    case 'limit-up-opened':
      return previous?.atLimitUp === true && !atLimitUp(quote)
    default:
      return false
  }
}

/**
 * Alerts that fire on this check: not fired yet, quoted now, and their condition holds
 * (ADR 0009: single-shot, and an alert that already holds when created fires on the next check).
 */
export function dueAlerts(
  alerts: readonly Alert[],
  quotes: Partial<Record<InstrumentId, Quote>>,
  previous: Partial<Record<InstrumentId, PreviousState>>,
): Alert[] {
  return alerts.filter((alert) => {
    if (alert.firedAt !== null) return false
    const quote = quotes[alert.instrumentId]
    return (
      quote !== undefined && conditionHolds(alert.condition, quote, previous[alert.instrumentId])
    )
  })
}

/** The state to remember for the next check. */
export function nextPreviousState(
  quotes: Partial<Record<InstrumentId, Quote>>,
): Partial<Record<InstrumentId, PreviousState>> {
  const result: Partial<Record<InstrumentId, PreviousState>> = {}
  for (const quote of Object.values(quotes)) {
    if (quote) result[quote.id] = { atLimitUp: atLimitUp(quote) }
  }
  return result
}
