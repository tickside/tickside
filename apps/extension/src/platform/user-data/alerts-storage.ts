import { z } from 'zod/mini'

import type { Alert, AlertTarget } from '@/domain/alerts'
import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'

import { onKeysChanged, readKeys, removeKeys } from '../storage'
import { writeKeepingUnknown } from './compat'

/**
 * Layout in `chrome.storage.sync` (docs/plans/alerts-v2.md, ADR 0007's one-item-per-thing rule):
 *
 *   alert.<id>   { v: 2, ...Alert }   one item per alert, ordered by `createdAt`
 *
 * (Alerts v1 kept everything in one `alerts` item, ADR 0009; its conversion was removed on
 * 2026-12-08, once the only user's data had been converted.)
 */
const PREFIX = 'alert.'
const keyOf = (id: string) => `${PREFIX}${id}`
/** The sync key an alert is stored under (for the backup's checks). */
export const keyOfAlert = keyOf
/** Whether a sync key holds an alert (for the backup). */
export const isAlertKey = (key: string) => key.startsWith(PREFIX)

const instrumentIds = z.array(z.string())

// Nested objects are strict: an alert with a field this version does not know inside them (a newer
// version's) is skipped as unreadable and never rewritten, rather than rewritten without it (ADR 0021).
const conditionSchema = z.strictObject({
  metric: z.string(),
  op: z.enum(['gte', 'lte', 'true']),
  value: z.optional(z.number()),
  params: z.optional(z.record(z.string(), z.number())),
})

const targetSchema = z.union([
  z.strictObject({ kind: z.literal('instruments'), ids: instrumentIds }),
  z.strictObject({ kind: z.literal('group'), groupId: z.string() }),
])

const alertSchema = z.object({
  v: z.literal(2),
  id: z.string(),
  target: targetSchema,
  conditions: z.array(conditionSchema),
  repeat: z.enum(['once', 'daily', 'rearm']),
  cooldownMinutes: z.number(),
  extendedHours: z.optional(z.literal(true)),
  enabled: z.boolean(),
  muted: instrumentIds,
  fired: z.record(z.string(), z.number()),
  createdAt: z.number(),
})

const onlyIds = (values: readonly string[]): InstrumentId[] => values.filter(isInstrumentId)

function parseAlert(value: unknown): Alert | null {
  const parsed = alertSchema.safeParse(value)
  if (!parsed.success) return null
  const { v: _, target, muted, fired, ...rest } = parsed.data
  const ids: AlertTarget =
    target.kind === 'instruments' ? { kind: 'instruments', ids: onlyIds(target.ids) } : target
  return {
    ...rest,
    target: ids,
    muted: onlyIds(muted),
    fired: Object.fromEntries(Object.entries(fired).filter(([id]) => isInstrumentId(id))),
  }
}

const record = (alert: Alert) => ({ v: 2, ...alert })

/**
 * Reads every alert, oldest first. Unreadable items are skipped, and stay in storage untouched.
 * Top-level fields this version does not know (from a newer one) are kept when it writes the alert
 * back (ADR 0021).
 */
export async function loadAlerts(): Promise<Alert[]> {
  const stored = await readKeys('sync', null)
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(PREFIX))
    .flatMap(([key, value]) => {
      const alert = parseAlert(value)
      if (!alert) console.warn(`[tickside] skipping unreadable alert ${key}`)
      return alert ? [alert] : []
    })
    .toSorted((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
}

/** Writes changed alerts and removes deleted ones, in one `set` and one `remove`. */
export async function saveAlerts(
  next: readonly Alert[],
  previous: readonly Alert[],
): Promise<void> {
  const before = new Map(previous.map((alert) => [alert.id, alert]))
  const writes: Record<string, { v: number } & Record<string, unknown>> = {}
  for (const alert of next) {
    const old = before.get(alert.id)
    if (!old || JSON.stringify(old) !== JSON.stringify(alert))
      writes[keyOf(alert.id)] = record(alert)
  }
  const kept = new Set(next.map((alert) => alert.id))
  await writeKeepingUnknown(writes, () => Object.keys(alertSchema.shape))
  await removeKeys(
    'sync',
    previous.filter((alert) => !kept.has(alert.id)).map((alert) => keyOf(alert.id)),
  )
}

export function onAlertsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.some((key) => key.startsWith(PREFIX))) listener()
  })
}
