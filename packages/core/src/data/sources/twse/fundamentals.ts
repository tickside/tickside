import { z } from 'zod/mini'

import type { ExRightsEvent, Valuation } from '../../../domain/fundamentals'
import { instrumentId, type InstrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { cellNumber, rocToIso } from '../roc-date'
import { readValuations, type DatedValuation } from '../valuation-table'
import { SourceError } from '../../http/errors'
import { TWSE_OPENAPI, TWSE_SOURCE, twseLimiter, twseOpenapiLimiter } from './client'

const idOf = (code: string): InstrumentId | null => {
  try {
    return instrumentId('tse', code.trim())
  } catch {
    return null
  }
}

// docs/research/data-sources.md §4 — BWIBBU_ALL: valuation of every listed stock (~110 KB).
const valuationSchema = rowsOf(
  z.object({
    Date: z.string(),
    Code: z.string(),
    PEratio: z.string(),
    DividendYield: z.string(),
    PBratio: z.string(),
  }),
  { source: TWSE_SOURCE, list: 'BWIBBU_ALL' },
)

export function normalizeTwseValuation(
  rows: z.infer<typeof valuationSchema>,
): Partial<Record<InstrumentId, Valuation>> {
  const result: Partial<Record<InstrumentId, Valuation>> = {}
  for (const row of rows) {
    const id = idOf(row.Code)
    const date = rocToIso(row.Date)
    if (!id || !date) continue
    const dividendYield = cellNumber(row.DividendYield)
    result[id] = {
      pe: cellNumber(row.PEratio),
      dividendYield: dividendYield === null ? null : dividendYield / 100,
      pb: cellNumber(row.PBratio),
      date,
    }
  }
  return result
}

export async function fetchTwseValuation(signal?: AbortSignal) {
  const rows = await requestJson(`${TWSE_OPENAPI}/exchangeReport/BWIBBU_ALL`, valuationSchema, {
    source: TWSE_SOURCE,
    signal,
    limiter: twseOpenapiLimiter,
  })
  return normalizeTwseValuation(rows)
}

// BWIBBU_d: the same for a day in the past, back to 2005-09 (data-sources §20).
export const twseValuationDaySchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  fields: z.optional(z.array(z.string())),
  data: z.optional(z.array(z.array(z.union([z.string(), z.number()])))),
})

export function normalizeTwseValuationDay(
  response: z.infer<typeof twseValuationDaySchema>,
  date: string,
): Map<InstrumentId, DatedValuation> | null {
  if (response.stat.includes('沒有符合條件的資料')) return null
  if (response.stat !== 'OK' || response.date !== date.replaceAll('-', '')) {
    throw new SourceError('upstream', TWSE_SOURCE, `BWIBBU_d ${date}: ${response.stat}`)
  }
  return readValuations('tse', date, { source: TWSE_SOURCE, list: 'BWIBBU_d' }, response)
}

/** Every listed stock's valuation on `date` (~65 KB); `null` when there is none for that day. */
export async function fetchTwseValuationDay(date: string, signal?: AbortSignal) {
  const response = await requestJson(
    `https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?date=${date.replaceAll('-', '')}&selectType=ALL&response=json`,
    twseValuationDaySchema,
    { source: TWSE_SOURCE, signal, limiter: twseLimiter, timeoutMs: 20_000 },
  )
  return normalizeTwseValuationDay(response, date)
}

// TWT48U_ALL: announced ex-rights / ex-dividend dates (a few weeks around today).
const exRightsSchema = z.array(
  z.object({
    Date: z.string(),
    Code: z.string(),
    StockDividendRatio: z.optional(z.string()),
    SubscriptionRatio: z.optional(z.string()),
    SubscriptionPricePerShare: z.optional(z.string()),
    CashDividend: z.optional(z.string()),
  }),
)

export function normalizeTwseExRights(
  rows: z.infer<typeof exRightsSchema>,
): Partial<Record<InstrumentId, ExRightsEvent[]>> {
  const result: Partial<Record<InstrumentId, ExRightsEvent[]>> = {}
  for (const row of rows) {
    const id = idOf(row.Code)
    const date = rocToIso(row.Date)
    if (!id || !date) continue
    const ratio = cellNumber(row.SubscriptionRatio)
    const event: ExRightsEvent = {
      date,
      cashDividend: cellNumber(row.CashDividend) || null,
      stockDividend: cellNumber(row.StockDividendRatio) || null,
      subscription: ratio ? { ratio, price: cellNumber(row.SubscriptionPricePerShare) } : null,
    }
    ;(result[id] ??= []).push(event)
  }
  return result
}

export async function fetchTwseExRights(signal?: AbortSignal) {
  const rows = await requestJson(`${TWSE_OPENAPI}/exchangeReport/TWT48U_ALL`, exRightsSchema, {
    source: TWSE_SOURCE,
    signal,
    limiter: twseOpenapiLimiter,
  })
  return normalizeTwseExRights(rows)
}

export { exRightsSchema as twseExRightsSchema, valuationSchema as twseValuationSchema }
