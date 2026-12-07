import { z } from 'zod/mini'

import type { InstitutionalSpan, InstitutionalTotals } from '../../../domain/chips'
import { periodBounds, spanWithin } from '../../../domain/report-periods'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { readInstitutionalRows } from '../institutional-rows'
import { rocSpan } from '../roc-date'
import { TWSE_SOURCE, twseLimiter } from './client'

// docs/research/data-sources.md (BFI82U)
const totalsSchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  title: z.optional(z.string()),
  data: z.optional(z.array(z.array(z.string()))),
})

export type InstitutionalTotalsResponse = z.infer<typeof totalsSchema>
export { totalsSchema as institutionalTotalsSchema }

/** First day BFI82U has (chips-frontier §2 Q2); earlier dates are not asked for. */
export const TWSE_INSTITUTIONAL_FROM = '2004-04-07'

/** TWSE's answer for a date it has nothing for: a holiday, or data not yet published. */
const NO_DATA = '沒有符合條件的資料'

function fail(message: string): never {
  throw new SourceError('schema', TWSE_SOURCE, `BFI82U ${message}`)
}

const amount = (text: string | undefined) => {
  const value = Number((text ?? '').replaceAll(',', ''))
  return text && Number.isFinite(value) ? value : fail(`amount is not a number: ${text}`)
}

/** `null` when TWSE has nothing; throws on an error status or a missing group. */
function readReport(response: InstitutionalTotalsResponse) {
  if (response.stat.includes(NO_DATA)) return null
  if (response.stat !== 'OK') {
    throw new SourceError('upstream', TWSE_SOURCE, `BFI82U stat ${response.stat}`)
  }
  return readInstitutionalRows(response.data ?? [], amount, fail)
}

/** One day's report; `null` when TWSE has no data for the date. */
export function normalizeInstitutionalTotals(
  response: InstitutionalTotalsResponse,
): InstitutionalTotals | null {
  const flows = readReport(response)
  if (!flows) return null
  const date = response.date ?? ''
  if (!/^\d{8}$/.test(date)) fail(`date ${date}`)
  return { date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, ...flows }
}

/** A week's or month's report, its span read from the title. */
export function normalizeInstitutionalSpan(
  response: InstitutionalTotalsResponse,
  period: 'w' | 'm',
): InstitutionalSpan | null {
  const flows = readReport(response)
  if (!flows) return null
  const span = rocSpan(response.title ?? '') ?? fail(`title without a span: ${response.title}`)
  return { period, ...span, ...flows }
}

const compact = (date: string) => date.replaceAll('-', '')

async function report(query: string, signal?: AbortSignal) {
  return requestJson(
    `https://www.twse.com.tw/rwd/zh/fund/BFI82U?${query}&response=json`,
    totalsSchema,
    {
      source: TWSE_SOURCE,
      signal,
      limiter: twseLimiter,
    },
  )
}

/**
 * Whole-market institutional buy/sell in NT$ for a trading day (`YYYY-MM-DD`), or the latest
 * published day when `date` is omitted. `null` when TWSE has nothing for that date: a holiday,
 * today before publication, or a date before {@link TWSE_INSTITUTIONAL_FROM}.
 */
export async function fetchTwseInstitutionalTotals(
  date?: string,
  signal?: AbortSignal,
): Promise<InstitutionalTotals | null> {
  if (date && date < TWSE_INSTITUTIONAL_FROM) return null
  const day = date ? `&dayDate=${compact(date)}` : ''
  return normalizeInstitutionalTotals(await report(`type=day${day}`, signal))
}

/**
 * A week or calendar month summed by TWSE in one request. `anchor` must be the week's first
 * trading day: TWSE has nothing for its other days, and on a holiday or before the week is out
 * it answers with the previous week (data-sources §BFI82U). `null` when the answer is not for
 * the period `anchor` names, or the period starts before {@link TWSE_INSTITUTIONAL_FROM}.
 */
export async function fetchTwseInstitutionalSpan(
  period: 'w' | 'm',
  anchor: string,
  signal?: AbortSignal,
): Promise<InstitutionalSpan | null> {
  if (periodBounds(period, anchor).from < TWSE_INSTITUTIONAL_FROM) return null
  const query =
    period === 'w'
      ? `type=week&weekDate=${compact(anchor)}`
      : `type=month&monthDate=${compact(anchor).slice(0, 6)}01`
  const span = normalizeInstitutionalSpan(await report(query, signal), period)
  return span && spanWithin(period, anchor, span) ? span : null
}
