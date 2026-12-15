import { buildCondition, TEMPLATES, type AlertTemplate } from '@/compute/alert-templates'
import { AlertError, DEFAULT_COOLDOWN_MINUTES, type Alert, type AlertDraft } from '@/domain/alerts'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import type { RowState } from './holdings-view'

/**
 * Stop-profit and stop-loss on a holding (ADR 0020「停損停利提醒」): two alerts, since one
 * alert's conditions must all hold. Created from the holding page with one button; edited, paused
 * and removed like any alert.
 */

const template = (id: string): AlertTemplate => TEMPLATES.find((t) => t.id === id)!
export const GAIN = template('holding-gain')
export const LOSS = template('holding-loss')

/** Alerts that judge this instrument's holding: the ones the holding page lists. */
export function holdingAlertsOf(alerts: readonly Alert[], id: InstrumentId): Alert[] {
  return alerts.filter(
    (alert) =>
      alert.target.kind === 'instruments' &&
      alert.target.ids.includes(id) &&
      alert.conditions.some((condition) => condition.metric === 'holding-return'),
  )
}

/**
 * A percent field: a number above 0 and below `max`; empty is `undefined` (not asked for), else
 * `null`. A loss stops below 100 %: a return cannot fall to −100 % or under (the price would be 0).
 */
export function percentFrom(text: string, max = 1000): number | null | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return undefined
  const value = Number(trimmed)
  return Number.isFinite(value) && value > 0 && value < max ? value : null
}

/** The highest 停損 % a field takes (exclusive). */
export const MAX_LOSS_PERCENT = 100

/**
 * The alerts to create for a 停利 of `gain` % and a 停損 of `loss` % (either may be left out);
 * `null` while a field holds something that is not a percent, or both are empty. Each notifies
 * once, as the editor's default, and can be re-armed.
 */
export type StopKind = 'gain' | 'loss'
export const STOP_LABEL: Record<StopKind, string> = { gain: '停利', loss: '停損' }

export interface StopDraft {
  kind: StopKind
  draft: AlertDraft
}

export function stopDrafts(id: InstrumentId, gain: string, loss: string): StopDraft[] | null {
  const g = percentFrom(gain)
  const l = percentFrom(loss, MAX_LOSS_PERCENT)
  if (g === null || l === null || (g === undefined && l === undefined)) return null
  const draft = (kind: StopKind, t: AlertTemplate, value: number): StopDraft => ({
    kind,
    draft: {
      target: { kind: 'instruments', ids: [id] },
      conditions: [buildCondition(t, value)],
      repeat: 'once',
      cooldownMinutes: DEFAULT_COOLDOWN_MINUTES,
    },
  })
  return [
    ...(g === undefined ? [] : [draft('gain', GAIN, g)]),
    ...(l === undefined ? [] : [draft('loss', LOSS, l)]),
  ]
}

export interface StopsCreated {
  created: StopKind[]
  failed: { kind: StopKind; message: string }[]
}

/**
 * Adds each draft on its own: the store checks one alert at a time (a limit, a duplicate), so the
 * second can fail after the first is in. Only `AlertError`s are caught (they carry the reason).
 */
export function addStops(
  drafts: readonly StopDraft[],
  add: (draft: AlertDraft) => unknown,
): StopsCreated {
  const result: StopsCreated = { created: [], failed: [] }
  for (const { kind, draft } of drafts) {
    try {
      add(draft)
      result.created.push(kind)
    } catch (error) {
      if (!(error instanceof AlertError)) throw error
      result.failed.push({ kind, message: error.message })
    }
  }
  return result
}

/** The toast after `addStops`: what was created, and what was not and why. */
export function stopsMessage({ created, failed }: StopsCreated): string {
  const made = created.length > 0 ? `已建立${created.map((k) => STOP_LABEL[k]).join('與')}提醒` : ''
  const missed = failed.map(({ kind, message }) => `${STOP_LABEL[kind]}沒有建立：${message}`)
  return [made, ...missed].filter(Boolean).join('；')
}

/** The holding condition of an alert: the one the holding page reads. */
const holdingCondition = (alert: Alert) =>
  alert.conditions.find((c) => c.metric === 'holding-return')

/** The return an alert's holding condition asks for (`0.2`, `−0.1`); `null` for others. */
export function thresholdOf(alert: Alert): number | null {
  return holdingCondition(alert)?.value ?? null
}

/**
 * Which side a holding alert stops on, by its comparison (`≥` a return takes profit, `≤` stops a
 * loss), not by the sign of its threshold: 「持有報酬 ≥ −5%」 is a recovery, still a `≥`.
 */
export function stopKindOf(alert: Alert): StopKind | null {
  const op = holdingCondition(alert)?.op
  return op === 'gte' ? 'gain' : op === 'lte' ? 'loss' : null
}

/** Which way a stop's price rounds to a tick: the first tick at which the alert holds. */
export const tickDirection = (kind: StopKind) => (kind === 'gain' ? 'up' : 'down')

/**
 * Why the holding page offers no 停損停利 form, in words, when it has none: the reason the
 * position has no figures (as the background then judges nothing), or that it is flat.
 */
export function stopsUnavailableReason(state: RowState | null, held: boolean): string {
  switch (state) {
    case 'pending':
      return '除權息資料載入中，載入後才能設停損停利。'
    case 'unavailable':
      return '除權息資料沒有取到，持股與成本還不確定，暫時不能設停損停利。'
    case 'mismatch':
      return '交易紀錄對不上，修正後才能設停損停利。'
    default:
      return held ? '' : '持有中的部位才能設停損停利。'
  }
}

/**
 * The same reason in a few words, for the folded 停損停利 line (its hover has the sentence);
 * `''` when there is none to give, or when the position is flat (the line is not shown then).
 */
export function stopsUnavailableLabel(state: RowState | null): string {
  switch (state) {
    case 'pending':
      return '除權息資料載入中'
    case 'unavailable':
      return '除權息資料沒有取到'
    case 'mismatch':
      return '交易紀錄對不上'
    default:
      return ''
  }
}

/**
 * A stop's threshold as the holding page's 停損停利 line shows it: the return, signed and with
 * no trailing zeros (`+20%`, `−12.5%`). The sign is the return's, so a `≥ −5%` recovery reads
 * as one rather than as a 5 % gain.
 */
export function thresholdText(threshold: number): string {
  const sign = threshold > 0 ? '+' : threshold < 0 ? '−' : ''
  return `${sign}${Number((Math.abs(threshold) * 100).toFixed(2))}%`
}
