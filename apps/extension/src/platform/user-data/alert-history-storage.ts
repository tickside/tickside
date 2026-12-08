import { z } from 'zod/mini'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import { readKeys, removeKeys, writeKeys } from '../storage'

/**
 * Candle history the background fetched for K-line alert conditions (docs/plans/alerts-v2.md,
 * phase B), in `chrome.storage.local` under `alert-history`. Kept apart from the background state,
 * which is written every tick, because this changes about once a day. Entries are dated by the
 * market day they were fetched for; `data: null` is a failed fetch, retried after a while.
 */
export interface HistoryEntry<T> {
  /** Market date (`YYYY-MM-DD`, the instrument's time zone) the entry was fetched for. */
  day: string
  /** When it was fetched (epoch ms). */
  at: number
  data: T | null
}

const numbers = z.array(z.number())
// The shapes of core's `DailyBars` and `IntradayProfile` (compute/daily-signals.ts), as stored.
const dailySchema = z.object({
  date: z.array(z.string()),
  high: numbers,
  low: numbers,
  close: numbers,
})
const intradaySchema = z.object({ marks: numbers, cumulative: numbers, days: z.number() })
export type StoredDaily = z.infer<typeof dailySchema>
export type StoredIntraday = z.infer<typeof intradaySchema>

export interface AlertHistory {
  daily: Partial<Record<InstrumentId, HistoryEntry<StoredDaily>>>
  intraday: Partial<Record<InstrumentId, HistoryEntry<StoredIntraday>>>
}

export const EMPTY_ALERT_HISTORY: AlertHistory = { daily: {}, intraday: {} }

const KEY = 'alert-history'
const entry = <T extends z.core.$ZodType>(data: T) =>
  z.object({ day: z.string(), at: z.number(), data: z.nullable(data) })
const schema = z.object({
  v: z.literal(1),
  daily: z.record(z.string(), entry(dailySchema)),
  intraday: z.record(z.string(), entry(intradaySchema)),
})

export async function loadAlertHistory(): Promise<AlertHistory> {
  const parsed = schema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { daily: {}, intraday: {} }
  return { daily: parsed.data.daily, intraday: parsed.data.intraday }
}

export async function saveAlertHistory(history: AlertHistory): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 1, ...history } })
}

export async function clearAlertHistory(): Promise<void> {
  await removeKeys('local', [KEY])
}
