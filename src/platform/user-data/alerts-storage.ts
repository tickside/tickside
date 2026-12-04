import { z } from 'zod/mini'

import type { Alert } from '@/domain/alerts'
import { isInstrumentId } from '@/domain/instrument'

import { onKeysChanged, readKeys, writeKeys } from '../storage'

/** All alerts in one `chrome.storage.sync` item, key `alerts` (ADR 0009). */
const KEY = 'alerts'

const conditionSchema = z.union([
  z.object({ kind: z.enum(['price-above', 'price-below']), price: z.number() }),
  z.object({ kind: z.enum(['change-above', 'change-below']), ratio: z.number() }),
  z.object({ kind: z.enum(['limit-up', 'limit-down', 'limit-up-opened']) }),
])

const alertSchema = z.object({
  id: z.string(),
  instrumentId: z.string(),
  condition: conditionSchema,
  createdAt: z.number(),
  firedAt: z.nullable(z.number()),
})

const recordSchema = z.object({ v: z.literal(1), items: z.array(z.unknown()) })

/** Reads all alerts; unreadable entries (e.g. a condition from a newer version) are skipped. */
export async function loadAlerts(): Promise<Alert[]> {
  const record = recordSchema.safeParse((await readKeys('sync', [KEY]))[KEY])
  if (!record.success) return []
  return record.data.items.flatMap((item) => {
    const parsed = alertSchema.safeParse(item)
    if (!parsed.success || !isInstrumentId(parsed.data.instrumentId)) return []
    return [{ ...parsed.data, instrumentId: parsed.data.instrumentId }]
  })
}

export async function saveAlerts(alerts: readonly Alert[]): Promise<void> {
  await writeKeys('sync', { [KEY]: { v: 1, items: alerts } })
}

export function onAlertsChanged(listener: () => void): () => void {
  return onKeysChanged('sync', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
