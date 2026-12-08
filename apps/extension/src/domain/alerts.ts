import type { InstrumentId } from '@tickside/core/domain/instrument'

/**
 * Alerts v2 (docs/plans/alerts-v2.md): a target (instruments or a watchlist group), conditions
 * that must all hold, and a repeat mode. Conditions name a metric from the registry in
 * `compute/alert-metrics.ts`; the UI offers them as templates (`compute/alert-templates.ts`).
 */

/** `gte` / `lte` compare a numeric metric with `value`; `true` holds when a flag metric is set. */
export type AlertOp = 'gte' | 'lte' | 'true'

export interface AlertCondition {
  /** Metric id (`compute/alert-metrics.ts`). An unknown id never holds (e.g. from a newer version). */
  metric: string
  op: AlertOp
  /** Threshold in the metric's own unit; ratios are fractions (0.05 = 5 %). Absent for `true`. */
  value?: number
  /** Metric parameters, e.g. `{ minutes: 5 }`. */
  params?: Readonly<Record<string, number>>
}

export type AlertTarget =
  | { kind: 'instruments'; ids: readonly InstrumentId[] }
  /** Follows the group's membership as it changes. */
  | { kind: 'group'; groupId: string }

/**
 * - `once`: each target notifies once, then waits until re-armed.
 * - `daily`: each target notifies at most once per calendar day of its market.
 * - `rearm`: notifies each time the conditions start to hold again, at least `cooldownMinutes`
 *   apart; a crossing during the cool-down is not reported.
 */
export type AlertRepeat = 'once' | 'daily' | 'rearm'

export interface Alert {
  id: string
  target: AlertTarget
  conditions: readonly AlertCondition[]
  repeat: AlertRepeat
  cooldownMinutes: number
  /**
   * US stocks are also checked in the pre-market, post-market and overnight sessions, on the
   * last Nasdaq trade (ADR 0016; price and change conditions only). Absent means off.
   */
  extendedHours?: true
  /** Paused alerts are kept but not checked. */
  enabled: boolean
  /** Members of a group (or listed instruments) not checked by this alert. */
  muted: readonly InstrumentId[]
  /** Last notification per instrument (epoch ms). */
  fired: Readonly<Partial<Record<InstrumentId, number>>>
  createdAt: number
}

/** What the editor produces; the rest of an alert is bookkeeping. */
export interface AlertDraft {
  target: AlertTarget
  conditions: readonly AlertCondition[]
  repeat: AlertRepeat
  cooldownMinutes: number
  extendedHours?: boolean
}

/** One sync item per alert (≤ 8 KB each); the count keeps the total well inside sync's 100 KB. */
export const MAX_ALERTS = 100
export const MAX_TARGETS = 50
export const MAX_CONDITIONS = 3
export const DEFAULT_COOLDOWN_MINUTES = 10
export const COOLDOWN_RANGE = { min: 1, max: 240 } as const

export class AlertError extends Error {
  override readonly name = 'AlertError'
}

export function validateDraft(draft: AlertDraft): void {
  const { target, conditions } = draft
  if (target.kind === 'instruments') {
    if (target.ids.length === 0) throw new AlertError('至少選一檔商品')
    if (target.ids.length > MAX_TARGETS) throw new AlertError(`最多 ${MAX_TARGETS} 檔商品`)
  }
  if (conditions.length === 0) throw new AlertError('至少要有一個條件')
  if (conditions.length > MAX_CONDITIONS) throw new AlertError(`最多 ${MAX_CONDITIONS} 個條件`)
  for (const condition of conditions) {
    if (condition.op !== 'true' && !Number.isFinite(condition.value)) {
      throw new AlertError('條件的數值不正確')
    }
  }
  if (
    draft.repeat === 'rearm' &&
    !(draft.cooldownMinutes >= COOLDOWN_RANGE.min && draft.cooldownMinutes <= COOLDOWN_RANGE.max)
  ) {
    throw new AlertError(`間隔要在 ${COOLDOWN_RANGE.min}–${COOLDOWN_RANGE.max} 分鐘之間`)
  }
}

const sameTarget = (a: AlertTarget, b: AlertTarget) =>
  a.kind === 'group'
    ? b.kind === 'group' && a.groupId === b.groupId
    : b.kind === 'instruments' && a.ids.toSorted().join() === b.ids.toSorted().join()

const sameDraft = (alert: Alert, draft: AlertDraft) =>
  sameTarget(alert.target, draft.target) &&
  JSON.stringify(alert.conditions) === JSON.stringify(draft.conditions) &&
  alert.repeat === draft.repeat &&
  Boolean(alert.extendedHours) === Boolean(draft.extendedHours)

/** Off is left out rather than stored as `false`, so alerts saved before the option stay equal. */
function normalize(draft: AlertDraft): AlertDraft & { extendedHours?: true } {
  return {
    target:
      draft.target.kind === 'instruments'
        ? { kind: 'instruments', ids: [...new Set(draft.target.ids)] }
        : { ...draft.target },
    conditions: draft.conditions.map((condition) => ({ ...condition })),
    repeat: draft.repeat,
    cooldownMinutes: draft.cooldownMinutes,
    ...(draft.extendedHours ? { extendedHours: true } : {}),
  }
}

export function addAlert(
  alerts: readonly Alert[],
  draft: AlertDraft,
  options: { id: string; now: number },
): Alert[] {
  if (alerts.length >= MAX_ALERTS) throw new AlertError(`最多 ${MAX_ALERTS} 個提醒`)
  const next = normalize(draft)
  validateDraft(next)
  if (alerts.some((alert) => alert.enabled && sameDraft(alert, next))) {
    throw new AlertError('已經有相同的提醒')
  }
  return [
    ...alerts,
    { id: options.id, ...next, enabled: true, muted: [], fired: {}, createdAt: options.now },
  ]
}

/** Replaces what the editor owns; the alert starts over (re-enabled, nothing fired yet). */
export function updateAlert(alerts: readonly Alert[], id: string, draft: AlertDraft): Alert[] {
  const next = normalize(draft)
  validateDraft(next)
  if (alerts.some((alert) => alert.id !== id && alert.enabled && sameDraft(alert, next))) {
    throw new AlertError('已經有相同的提醒')
  }
  return alerts.map((alert) => {
    if (alert.id !== id) return alert
    // The editor owns the option: turned off, it goes rather than surviving the spread.
    const { extendedHours: _, ...kept } = alert
    return {
      ...kept,
      ...next,
      enabled: true,
      fired: {},
      muted: sameTarget(alert.target, next.target) ? alert.muted : [],
    }
  })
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

/** Watches again from scratch: forgets every notification (or one instrument's) and resumes. */
export function rearmAlert(
  alerts: readonly Alert[],
  id: string,
  instrument?: InstrumentId,
): Alert[] {
  return alerts.map((alert) => {
    if (alert.id !== id) return alert
    if (!instrument) return { ...alert, enabled: true, fired: {} }
    const { [instrument]: _, ...fired } = alert.fired
    return { ...alert, enabled: true, fired }
  })
}

export function setAlertEnabled(alerts: readonly Alert[], id: string, enabled: boolean): Alert[] {
  return alerts.map((alert) =>
    alert.id === id && alert.enabled !== enabled ? { ...alert, enabled } : alert,
  )
}

export function setInstrumentMuted(
  alerts: readonly Alert[],
  id: string,
  instrument: InstrumentId,
  muted: boolean,
): Alert[] {
  return alerts.map((alert) => {
    if (alert.id !== id || alert.muted.includes(instrument) === muted) return alert
    return {
      ...alert,
      muted: muted
        ? [...alert.muted, instrument]
        : alert.muted.filter((existing) => existing !== instrument),
    }
  })
}

/** Records notifications sent at `at`. */
export function recordFirings(
  alerts: readonly Alert[],
  firings: readonly { alertId: string; instrumentId: InstrumentId }[],
  at: number,
): Alert[] {
  if (firings.length === 0) return [...alerts]
  return alerts.map((alert) => {
    const mine = firings.filter((firing) => firing.alertId === alert.id)
    if (mine.length === 0) return alert
    const fired = { ...alert.fired }
    for (const firing of mine) fired[firing.instrumentId] = at
    return { ...alert, fired }
  })
}

export interface GroupMembers {
  id: string
  name: string
  items: readonly InstrumentId[]
}

/**
 * Everything the target names, muted ones included; `null` when its group no longer exists
 * (the alert then stops rather than silently watching nothing).
 */
export function targetMembers(
  alert: Pick<Alert, 'target'>,
  groups: readonly GroupMembers[],
): InstrumentId[] | null {
  const { target } = alert
  if (target.kind === 'instruments') return [...target.ids]
  const group = groups.find((g) => g.id === target.groupId)
  return group ? [...group.items] : null
}

/** A `once` alert whose every checked instrument has notified. */
export function isSpent(alert: Alert, members: readonly InstrumentId[]): boolean {
  if (alert.repeat !== 'once') return false
  const checked = members.filter((id) => !alert.muted.includes(id))
  return checked.length > 0 && checked.every((id) => alert.fired[id] !== undefined)
}

/** Instruments the background checks for this alert now; empty when paused or spent. */
export function activeMembers(alert: Alert, groups: readonly GroupMembers[]): InstrumentId[] {
  if (!alert.enabled) return []
  const members = targetMembers(alert, groups)
  if (!members) return []
  return members.filter(
    (id) =>
      !alert.muted.includes(id) && !(alert.repeat === 'once' && alert.fired[id] !== undefined),
  )
}
