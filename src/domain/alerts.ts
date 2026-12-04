import type { InstrumentId } from './instrument'

/** Conditions an alert can watch (ADR 0009). Ratios are fractions: 0.05 = 5 %. */
export type AlertCondition =
  | { kind: 'price-above'; price: number }
  | { kind: 'price-below'; price: number }
  | { kind: 'change-above'; ratio: number }
  | { kind: 'change-below'; ratio: number }
  | { kind: 'limit-up' }
  | { kind: 'limit-down' }
  | { kind: 'limit-up-opened' }

export type AlertKind = AlertCondition['kind']

export interface Alert {
  id: string
  instrumentId: InstrumentId
  condition: AlertCondition
  createdAt: number
  /** When it fired (epoch ms); a fired alert is no longer checked until re-armed. */
  firedAt: number | null
}

/** One sync item holds them all: 50 alerts ≈ 6 KB, under the 8 KB item limit. */
export const MAX_ALERTS = 50

export class AlertError extends Error {
  override readonly name = 'AlertError'
}

export function addAlert(
  alerts: readonly Alert[],
  instrumentId: InstrumentId,
  condition: AlertCondition,
  options: { id: string; now: number },
): Alert[] {
  if (alerts.length >= MAX_ALERTS) throw new AlertError(`最多 ${MAX_ALERTS} 個提醒`)
  if ('price' in condition && !(condition.price > 0)) throw new AlertError('價格要大於 0')
  if ('ratio' in condition && !Number.isFinite(condition.ratio))
    throw new AlertError('漲跌幅不正確')
  const duplicate = alerts.some(
    (alert) =>
      alert.instrumentId === instrumentId &&
      alert.firedAt === null &&
      JSON.stringify(alert.condition) === JSON.stringify(condition),
  )
  if (duplicate) throw new AlertError('已經有相同的提醒')
  return [
    ...alerts,
    { id: options.id, instrumentId, condition, createdAt: options.now, firedAt: null },
  ]
}

export function removeAlert(alerts: readonly Alert[], id: string): Alert[] {
  return alerts.filter((alert) => alert.id !== id)
}

/** Puts a removed alert back where it was (undo); no-op if it is already there. */
export function restoreAlert(alerts: readonly Alert[], alert: Alert, index: number): Alert[] {
  if (alerts.some((existing) => existing.id === alert.id)) return [...alerts]
  const next = [...alerts]
  next.splice(Math.min(index, next.length), 0, alert)
  return next
}

/** Watches a fired alert again. */
export function rearmAlert(alerts: readonly Alert[], id: string): Alert[] {
  return alerts.map((alert) => (alert.id === id ? { ...alert, firedAt: null } : alert))
}

export function markFired(alerts: readonly Alert[], ids: ReadonlySet<string>, at: number): Alert[] {
  return alerts.map((alert) =>
    ids.has(alert.id) && alert.firedAt === null ? { ...alert, firedAt: at } : alert,
  )
}

/** Plain-language condition, e.g. `價格 ≥ 2,300`, with the caller's number formatting. */
export function describeCondition(
  condition: AlertCondition,
  format: { price: (value: number) => string; percent: (ratio: number) => string },
): string {
  switch (condition.kind) {
    case 'price-above':
      return `價格 ≥ ${format.price(condition.price)}`
    case 'price-below':
      return `價格 ≤ ${format.price(condition.price)}`
    case 'change-above':
      return `漲跌幅 ≥ ${format.percent(condition.ratio)}`
    case 'change-below':
      return `漲跌幅 ≤ ${format.percent(condition.ratio)}`
    case 'limit-up':
      return '觸及漲停'
    case 'limit-down':
      return '觸及跌停'
    case 'limit-up-opened':
      return '漲停打開'
    default:
      return unreachable(condition)
  }
}

function unreachable(value: never): never {
  throw new Error(`Unhandled alert condition: ${JSON.stringify(value)}`)
}
