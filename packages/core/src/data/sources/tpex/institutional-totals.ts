import { z } from 'zod/mini'

import type { InstitutionalSpan, InstitutionalTotals } from '../../../domain/chips'
import { periodBounds, spanWithin } from '../../../domain/report-periods'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { readInstitutionalRows } from '../institutional-rows'
import { rocSpan } from '../roc-date'
import { TPEX_SOURCE, tpexLimiter } from './client'

// docs/research/chips-frontier.md §3.3: TPEx's counterpart of TWSE BFI82U, same groups and the
// same rule that 外資自營商 is already inside the dealer rows and left out of the total.
const summarySchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  tables: z.array(
    z.object({
      subtitle: z.optional(z.string()),
      fields: z.optional(z.array(z.string())),
      data: z.array(z.array(z.string())),
    }),
  ),
})

export type TpexSummaryResponse = z.infer<typeof summarySchema>
export { summarySchema as tpexSummarySchema }

/**
 * First day with every group (data-sources §12): 2018-01-08 and 01-10 lack the foreign rows and
 * 2017 has none, so earlier dates are not asked for.
 */
export const TPEX_INSTITUTIONAL_FROM = '2018-01-15'

function fail(message: string): never {
  throw new SourceError('schema', TPEX_SOURCE, `insti/summary ${message}`)
}

const amount = (text: string | undefined) => {
  const value = Number((text ?? '').replaceAll(',', ''))
  return text && Number.isFinite(value) ? value : fail(`amount: ${text}`)
}

/** `null` when TPEx has no rows (a holiday, or not yet published); throws on a missing group. */
function readReport(response: TpexSummaryResponse) {
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', TPEX_SOURCE, `insti/summary stat ${response.stat}`)
  }
  const rows = response.tables[0]?.data ?? []
  return rows.length === 0 ? null : readInstitutionalRows(rows, amount, fail)
}

export function normalizeTpexInstitutionalTotals(
  response: TpexSummaryResponse,
): InstitutionalTotals | null {
  const flows = readReport(response)
  if (!flows) return null
  const date = response.date ?? ''
  if (!/^\d{8}$/.test(date)) fail(`date ${date}`)
  return { date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, ...flows }
}

/** A week's or month's report, its span read from the table's subtitle. */
export function normalizeTpexInstitutionalSpan(
  response: TpexSummaryResponse,
  period: 'w' | 'm',
): InstitutionalSpan | null {
  const flows = readReport(response)
  if (!flows) return null
  const subtitle = response.tables[0]?.subtitle ?? ''
  const span = rocSpan(subtitle) ?? fail(`subtitle without a span: ${subtitle}`)
  return { period, ...span, ...flows }
}

const TYPES = { d: 'Daily', w: 'Weekly', m: 'Monthly' } as const

async function report(type: keyof typeof TYPES, date: string | undefined, signal?: AbortSignal) {
  const query = date ? `&date=${date.replaceAll('-', '/')}` : ''
  const url = `https://www.tpex.org.tw/www/zh-tw/insti/summary?type=${TYPES[type]}${query}&response=json`
  return requestJson(url, summarySchema, { source: TPEX_SOURCE, signal, limiter: tpexLimiter })
}

/**
 * The latest published day, or `date` (`YYYY-MM-DD`); `null` if TPEx has nothing for it or it
 * is before {@link TPEX_INSTITUTIONAL_FROM}.
 */
export async function fetchTpexInstitutionalTotals(
  date?: string,
  signal?: AbortSignal,
): Promise<InstitutionalTotals | null> {
  if (date && date < TPEX_INSTITUTIONAL_FROM) return null
  return normalizeTpexInstitutionalTotals(await report('d', date, signal))
}

/**
 * A week or calendar month summed by TPEx in one request; the current one runs to today. Any
 * trading day of the week works, but a holiday is answered with the previous week
 * (data-sources §12). `null` when the answer is not for the period `anchor` names, or the period
 * starts before {@link TPEX_INSTITUTIONAL_FROM}.
 */
export async function fetchTpexInstitutionalSpan(
  period: 'w' | 'm',
  anchor: string,
  signal?: AbortSignal,
): Promise<InstitutionalSpan | null> {
  if (periodBounds(period, anchor).from < TPEX_INSTITUTIONAL_FROM) return null
  const date = period === 'm' ? `${anchor.slice(0, 7)}-01` : anchor
  const span = normalizeTpexInstitutionalSpan(await report(period, date, signal), period)
  return span && spanWithin(period, anchor, span) ? span : null
}
