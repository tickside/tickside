import { z } from 'zod/mini'

import { isInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'

import { onKeysChanged, readKeys, writeKeys } from '../storage'

/**
 * Alert history in `chrome.storage.local` (key `alerts.log`): one entry per instrument that
 * notified, written by the background only. Pages read it and keep their own "seen up to" mark
 * (ui `alertsSeenAt`), so the two never write the same item. Text is rendered when it fires: the
 * alert may be edited or deleted later, the record stays as it was.
 */
export interface AlertLogEntry {
  id: string
  alertId: string
  instrumentId: InstrumentId
  /** Epoch ms. */
  at: number
  /** Instrument label, e.g. `台積電 2330`. */
  name: string
  /** Conditions, e.g. `跌幅 ≥ 3.00%`. */
  condition: string
  /** Prices and values at the time, e.g. `現價 912（−3.2%）· 量 12,345 張`. */
  detail: string
}

const KEY = 'alerts.log'
export const LOG_MAX_ENTRIES = 500
export const LOG_MAX_AGE_MS = 30 * 24 * 60 * 60_000

const entrySchema = z.object({
  id: z.string(),
  alertId: z.string(),
  instrumentId: z.string(),
  at: z.number(),
  name: z.string(),
  condition: z.string(),
  detail: z.string(),
})
const recordSchema = z.object({ v: z.literal(1), entries: z.array(z.unknown()) })

/** Oldest first. */
export async function loadAlertLog(): Promise<AlertLogEntry[]> {
  const parsed = recordSchema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return []
  return parsed.data.entries.flatMap((value) => {
    const entry = entrySchema.safeParse(value)
    if (!entry.success || !isInstrumentId(entry.data.instrumentId)) return []
    return [{ ...entry.data, instrumentId: entry.data.instrumentId }]
  })
}

/** Appends and prunes to the last 30 days and 500 entries. */
export async function appendAlertLog(
  entries: readonly AlertLogEntry[],
  now: number,
): Promise<void> {
  if (entries.length === 0) return
  const kept = [...(await loadAlertLog()), ...entries]
    .filter((entry) => now - entry.at <= LOG_MAX_AGE_MS)
    .slice(-LOG_MAX_ENTRIES)
  await writeKeys('local', { [KEY]: { v: 1, entries: kept } })
}

export function onAlertLogChanged(listener: () => void): () => void {
  return onKeysChanged('local', (keys) => {
    if (keys.includes(KEY)) listener()
  })
}
