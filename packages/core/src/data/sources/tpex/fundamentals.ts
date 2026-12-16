import { z } from 'zod/mini'

import type { ExRightsEvent, Valuation } from '../../../domain/fundamentals'
import { instrumentId, type InstrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { cellNumber, rocToIso } from '../roc-date'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

const idOf = (code: string): InstrumentId | null => {
  try {
    return instrumentId('otc', code.trim())
  } catch {
    return null
  }
}

// docs/research/data-sources.md §5 — valuation of every TPEx stock (~150 KB).
const valuationSchema = rowsOf(
  z.object({
    Date: z.string(),
    SecuritiesCompanyCode: z.string(),
    PriceEarningRatio: z.string(),
    YieldRatio: z.string(),
    PriceBookRatio: z.string(),
  }),
  { source: TPEX_SOURCE, list: 'tpex_mainboard_peratio_analysis' },
)

export function normalizeTpexValuation(
  rows: z.infer<typeof valuationSchema>,
): Partial<Record<InstrumentId, Valuation>> {
  const result: Partial<Record<InstrumentId, Valuation>> = {}
  for (const row of rows) {
    const id = idOf(row.SecuritiesCompanyCode)
    const date = rocToIso(row.Date)
    if (!id || !date) continue
    const dividendYield = cellNumber(row.YieldRatio)
    result[id] = {
      pe: cellNumber(row.PriceEarningRatio),
      dividendYield: dividendYield === null ? null : dividendYield / 100,
      pb: cellNumber(row.PriceBookRatio),
      date,
    }
  }
  return result
}

export async function fetchTpexValuation(signal?: AbortSignal) {
  const rows = await requestJson(
    `${TPEX_OPENAPI}/tpex_mainboard_peratio_analysis`,
    valuationSchema,
    { source: TPEX_SOURCE, signal, limiter: tpexLimiter },
  )
  return normalizeTpexValuation(rows)
}

const exRightsSchema = z.array(
  z.object({
    ExRrightsExDividendDate: z.string(),
    SecuritiesCompanyCode: z.string(),
    StockDividendRatio: z.optional(z.string()),
    SubscriptionRatioToNewSharesIssued: z.optional(z.string()),
    SubscriptionPricePerShare: z.optional(z.string()),
    CashDividend: z.optional(z.string()),
  }),
)

export function normalizeTpexExRights(
  rows: z.infer<typeof exRightsSchema>,
): Partial<Record<InstrumentId, ExRightsEvent[]>> {
  const result: Partial<Record<InstrumentId, ExRightsEvent[]>> = {}
  for (const row of rows) {
    const id = idOf(row.SecuritiesCompanyCode)
    const date = rocToIso(row.ExRrightsExDividendDate)
    if (!id || !date) continue
    const ratio = cellNumber(row.SubscriptionRatioToNewSharesIssued)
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

export async function fetchTpexExRights(signal?: AbortSignal) {
  const rows = await requestJson(`${TPEX_OPENAPI}/tpex_exright_prepost`, exRightsSchema, {
    source: TPEX_SOURCE,
    signal,
    limiter: tpexLimiter,
  })
  return normalizeTpexExRights(rows)
}

export { exRightsSchema as tpexExRightsSchema, valuationSchema as tpexValuationSchema }
