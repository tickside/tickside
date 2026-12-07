import { z } from 'zod/mini'

import type { Flow, InstitutionalTotals } from '../../../domain/chips'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { TPEX_SOURCE, tpexLimiter } from './client'

// docs/research/chips-frontier.md §3.3: TPEx's counterpart of TWSE BFI82U, same rows and the same
// rule that 外資自營商 is already inside the dealer rows and left out of the total.
const summarySchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  tables: z.array(
    z.object({
      fields: z.optional(z.array(z.string())),
      data: z.array(z.array(z.string())),
    }),
  ),
})

export type TpexSummaryResponse = z.infer<typeof summarySchema>
export { summarySchema as tpexSummarySchema }

const ROWS: Record<string, keyof Omit<InstitutionalTotals, 'date'>> = {
  '外資及陸資(不含自營商)': 'foreign',
  外資自營商: 'foreignDealer',
  投信: 'trust',
  '自營商(自行買賣)': 'dealerSelf',
  '自營商(避險)': 'dealerHedge',
  三大法人合計: 'total',
}

function fail(message: string): never {
  throw new SourceError('schema', TPEX_SOURCE, message)
}

const amount = (text: string | undefined) => {
  const value = Number((text ?? '').replaceAll(',', ''))
  return text && Number.isFinite(value) ? value : fail(`insti/summary amount: ${text}`)
}

/**
 * TPEx-listed trading by the three institutional groups, NT$. `null` when TPEx has no rows for
 * the date (a holiday, or not yet published); throws when a known row is missing.
 */
export function normalizeTpexInstitutionalTotals(
  response: TpexSummaryResponse,
): InstitutionalTotals | null {
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', TPEX_SOURCE, `insti/summary stat ${response.stat}`)
  }
  const rows = response.tables[0]?.data ?? []
  if (rows.length === 0) return null
  const date = response.date ?? ''
  if (!/^\d{8}$/.test(date)) fail(`insti/summary date ${date}`)
  const flows: Partial<Record<keyof Omit<InstitutionalTotals, 'date'>, Flow>> = {}
  for (const [rawName, buy, sell, net] of rows) {
    // Sub-rows are indented with U+3000; the total carries a footnote mark.
    const key = ROWS[(rawName ?? '').replace(/^[\s　]+/, '').replace(/\*$/, '')]
    if (key) flows[key] = { buy: amount(buy), sell: amount(sell), net: amount(net) }
  }
  const { foreign, foreignDealer, trust, dealerSelf, dealerHedge, total } = flows
  if (!foreign || !foreignDealer || !trust || !dealerSelf || !dealerHedge || !total) {
    fail(`insti/summary is missing rows: ${Object.keys(flows).join(', ')}`)
  }
  return {
    date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`,
    foreign,
    foreignDealer,
    trust,
    dealerSelf,
    dealerHedge,
    total,
  }
}

/** The latest published day, or `date` (`YYYY-MM-DD`); `null` if TPEx has nothing for it. */
export async function fetchTpexInstitutionalTotals(
  date?: string,
  signal?: AbortSignal,
): Promise<InstitutionalTotals | null> {
  const query = date ? `&date=${date.replaceAll('-', '/')}` : ''
  const url = `https://www.tpex.org.tw/www/zh-tw/insti/summary?type=Daily${query}&response=json`
  const response = await requestJson(url, summarySchema, {
    source: TPEX_SOURCE,
    signal,
    limiter: tpexLimiter,
  })
  return normalizeTpexInstitutionalTotals(response)
}
