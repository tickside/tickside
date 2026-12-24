import { z } from 'zod/mini'

import type { ExRightsEvent, Valuation } from '../../../domain/fundamentals'
import { instrumentId, type InstrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { cellNumber, rocToIso } from '../roc-date'
import { TWSE_OPENAPI, TWSE_SOURCE, twseOpenapiLimiter } from './client'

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
