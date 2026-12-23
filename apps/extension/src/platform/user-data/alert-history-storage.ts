import { z } from 'zod/mini'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import { readKeys, removeKeys, writeKeys } from '../storage'

/**
 * History the background fetched for K-line and chip alert conditions (docs/plans/alerts-v2.md,
 * phases B and D), in `chrome.storage.local` under `alert-history`. Kept apart from the background
 * state, which is written every tick, because this changes about once a day. `data: null` is a
 * failed fetch, retried after a while.
 */
export interface HistoryEntry<T> {
  /**
   * Candles: the trading date (`marketDate`) the entry was fetched for. Chips: the data's latest
   * date (empty before any data came).
   */
  day: string
  /** When it was fetched (epoch ms). */
  at: number
  data: T | null
}

const numbers = z.array(z.number())
// The shapes of core's `DailyHistory` (compute/stock-features/history.ts) and `IntradayProfile`
// (compute/intraday-profile.ts), as stored.
const dailySchema = z.object({
  date: z.array(z.string()),
  high: numbers,
  low: numbers,
  close: numbers,
  volume: numbers,
  rescales: z.array(z.object({ date: z.string(), factor: z.number() })),
})
const intradaySchema = z.object({ marks: numbers, cumulative: numbers, days: z.number() })
// And of its `Series` of chips.
const institutionalSchema = z.object({
  date: z.array(z.string()),
  foreign: numbers,
  trust: numbers,
})
const marginSchema = z.object({ date: z.array(z.string()), balance: numbers })
// The parts of core's `DividendPayout` a holding needs (compute/positions.ts), for holding alerts.
const payoutPart = z.nullable(
  z.object({ amount: z.number(), exDate: z.string(), payDate: z.nullable(z.string()) }),
)
const dividendsSchema = z.array(z.object({ cash: payoutPart, stock: payoutPart }))
export type StoredDaily = z.infer<typeof dailySchema>
export type StoredIntraday = z.infer<typeof intradaySchema>
export type StoredInstitutional = z.infer<typeof institutionalSchema>
export type StoredMargin = z.infer<typeof marginSchema>
export type StoredDividends = z.infer<typeof dividendsSchema>

export interface AlertHistory {
  daily: Partial<Record<InstrumentId, HistoryEntry<StoredDaily>>>
  intraday: Partial<Record<InstrumentId, HistoryEntry<StoredIntraday>>>
  institutional: Partial<Record<InstrumentId, HistoryEntry<StoredInstitutional>>>
  margin: Partial<Record<InstrumentId, HistoryEntry<StoredMargin>>>
  /** A company's payouts, for holding alerts; `day` is the Taipei date it was fetched on. */
  dividends: Partial<Record<InstrumentId, HistoryEntry<StoredDividends>>>
}

export const EMPTY_ALERT_HISTORY: AlertHistory = {
  daily: {},
  intraday: {},
  institutional: {},
  margin: {},
  dividends: {},
}

const KEY = 'alert-history'
const entry = <T extends z.core.$ZodType>(data: T) =>
  z.object({ day: z.string(), at: z.number(), data: z.nullable(data) })
const schema = z.object({
  // 1 kept prices without their adjustments; all of it can be fetched again.
  v: z.literal(2),
  daily: z.record(z.string(), entry(dailySchema)),
  intraday: z.record(z.string(), entry(intradaySchema)),
  institutional: z.optional(z.record(z.string(), entry(institutionalSchema))),
  margin: z.optional(z.record(z.string(), entry(marginSchema))),
  dividends: z.optional(z.record(z.string(), entry(dividendsSchema))),
})

export async function loadAlertHistory(): Promise<AlertHistory> {
  const parsed = schema.safeParse((await readKeys('local', [KEY]))[KEY])
  if (!parsed.success) return { ...EMPTY_ALERT_HISTORY }
  const { daily, intraday, institutional = {}, margin = {}, dividends = {} } = parsed.data
  return { daily, intraday, institutional, margin, dividends }
}

export async function saveAlertHistory(history: AlertHistory): Promise<void> {
  await writeKeys('local', { [KEY]: { v: 2, ...history } })
}

export async function clearAlertHistory(): Promise<void> {
  await removeKeys('local', [KEY])
}
