import { z } from 'zod/mini'

import { alertFromV1, type Alert, type AlertTarget } from '@/domain/alerts'
import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'

import { onKeysChanged, readKeys, removeKeys, writeKeys } from '../storage'

/**
 * Layout in `chrome.storage.sync` (docs/plans/alerts-v2.md, ADR 0007's one-item-per-thing rule):
 *
 *   alert.<id>   { v: 2, ...Alert }   one item per alert, ordered by `createdAt`
 *
 * Alerts v1 kept everything in one `alerts` item (ADR 0009). It is converted on first read and
 * removed; the conversion is deterministic, so two contexts migrating at once write the same.
 */
const PREFIX = 'alert.'
const LEGACY_KEY = 'alerts'
const keyOf = (id: string) => `${PREFIX}${id}`

const instrumentIds = z.array(z.string())

const conditionSchema = z.object({
  metric: z.string(),
  op: z.enum(['gte', 'lte', 'true']),
  value: z.optional(z.number()),
  params: z.optional(z.record(z.string(), z.number())),
})

const targetSchema = z.union([
  z.object({ kind: z.literal('instruments'), ids: instrumentIds }),
  z.object({ kind: z.literal('group'), groupId: z.string() }),
])

const alertSchema = z.object({
  v: z.literal(2),
  id: z.string(),
  target: targetSchema,
  conditions: z.array(conditionSchema),
  repeat: z.enum(['once', 'daily', 'rearm']),
  cooldownMinutes: z.number(),
  enabled: z.boolean(),
  muted: instrumentIds,
  fired: z.record(z.string(), z.number()),
  createdAt: z.number(),
})

const legacySchema = z.object({ v: z.literal(1), items: z.array(z.unknown()) })
const legacyItemSchema = z.object({
  id: z.string(),
  instrumentId: z.string(),
  condition: z.union([
    z.object({ kind: z.enum(['price-above', 'price-below']), price: z.number() }),
    z.object({ kind: z.enum(['change-above', 'change-below']), ratio: z.number() }),
    z.object({ kind: z.enum(['limit-up', 'limit-down', 'limit-up-opened']) }),
  ]),
  createdAt: z.number(),
  firedAt: z.nullable(z.number()),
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

/** Converts a v1 `alerts` item, if any, into per-alert items and removes it. */
async function migrateLegacy(stored: Record<string, unknown>): Promise<void> {
  if (!(LEGACY_KEY in stored)) return
  const legacy = legacySchema.safeParse(stored[LEGACY_KEY])
  const writes: Record<string, unknown> = {}
  if (legacy.success) {
    for (const value of legacy.data.items) {
      // An entry v1 itself could not read is dropped, as v1 did.
      const parsed = legacyItemSchema.safeParse(value)
      if (!parsed.success) continue
      const item = parsed.data
      if (!isInstrumentId(item.instrumentId) || keyOf(item.id) in stored) continue
      const alert = alertFromV1({ ...item, instrumentId: item.instrumentId })
      writes[keyOf(alert.id)] = record(alert)
    }
  }
  await writeKeys('sync', writes)
  await removeKeys('sync', [LEGACY_KEY])
  Object.assign(stored, writes)
}

/** Reads every alert, oldest first. Unreadable items (e.g. from a newer version) are skipped. */
export async function loadAlerts(): Promise<Alert[]> {
  const stored = await readKeys('sync', null)
  await migrateLegacy(stored)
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
  const writes: Record<string, unknown> = {}
  for (const alert of next) {
    const old = before.get(alert.id)
    if (!old || JSON.stringify(old) !== JSON.stringify(alert))
      writes[keyOf(alert.id)] = record(alert)
  }
  const kept = new Set(next.map((alert) => alert.id))
  await writeKeys('sync', writes)
  await removeKeys(
    'sync',
    previous.filter((alert) => !kept.has(alert.id)).map((alert) => keyOf(alert.id)),
  )
}

export function onAlertsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.some((key) => key.startsWith(PREFIX) || key === LEGACY_KEY)) listener()
  })
}
