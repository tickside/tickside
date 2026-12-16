import { z } from 'zod/mini'

import type {
  AttentionNotice,
  AttentionWarning,
  AttentionWarningList,
  Disposition,
} from '../../../domain/trading-notices'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import {
  idFor,
  matchEveryMinutes,
  plainText,
  readColumns,
  readEach,
  rocDate,
  type ReadRows,
  type Row,
  rocPeriod,
} from '../announcement-table'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

// docs/research/data-sources.md §14: TPEx's bulletin pages, filtered by a date range.
const bulletinSchema = z.object({
  stat: z.string(),
  tables: z.array(
    z.object({
      fields: z.array(z.string()),
      // Read as text one row at a time: an odd cell leaves out its row alone (ADR 0022).
      data: z.array(z.array(z.unknown())),
    }),
  ),
})

export type TpexBulletinResponse = z.infer<typeof bulletinSchema>
export { bulletinSchema as tpexBulletinSchema }

function failer(page: string) {
  return (message: string): never => {
    throw new SourceError('schema', TPEX_SOURCE, `bulletin/${page} ${message}`)
  }
}

/** Each row through `read`, one at a time: a row it cannot read is left out and reported. */
function eachRow<K extends string, T>(
  rows: Row<K | 'code'>[],
  list: string,
  read: (cell: Row<K | 'code'>) => T,
): ReadRows<T> {
  return readEach(rows, read, {
    source: TPEX_SOURCE,
    list,
    venue: 'otc',
    codeOf: (cell) => cell('code'),
  })
}

function tableOf(response: TpexBulletinResponse, page: string) {
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', TPEX_SOURCE, `bulletin/${page} stat ${response.stat}`)
  }
  return response.tables[0] ?? failer(page)('no table')
}

/** One row per announcement; a security announced on two days has two rows. */
export function normalizeTpexAttention(response: TpexBulletinResponse): ReadRows<AttentionNotice> {
  const table = tableOf(response, 'attention')
  const fail = failer('attention')
  const columns = { code: '證券代號', reason: '注意交易資訊', date: '公告日期' }
  return eachRow(
    readColumns(table.fields, table.data, columns, fail),
    'bulletin/attention',
    (cell) => ({
      id: idFor('otc', cell('code'), fail),
      announced: rocDate(cell('date')) ?? fail(`date ${cell('date')}`),
      reason: plainText(cell('reason')),
    }),
  )
}

export function normalizeTpexDispositions(response: TpexBulletinResponse): ReadRows<Disposition> {
  const table = tableOf(response, 'disposal')
  const fail = failer('disposal')
  const columns = {
    announced: '公布日期',
    code: '證券代號',
    period: '處置起訖時間',
    reason: '處置原因',
    measure: '處置措施',
    detail: '處置內容',
  }
  return eachRow(
    readColumns(table.fields, table.data, columns, fail),
    'bulletin/disposal',
    (cell) => ({
      id: idFor('otc', cell('code'), fail),
      announced: rocDate(cell('announced')) ?? fail(`date ${cell('announced')}`),
      ...(rocPeriod(cell('period')) ?? fail(`period ${cell('period')}`)),
      measure: cell('measure'),
      reason: plainText(cell('reason')),
      matchEveryMinutes: matchEveryMinutes(cell('detail')),
    }),
  )
}

// The 注意累計 list has no bulletin page; the OpenAPI serves the latest one, dated per row.
// Rows are checked one at a time (ADR 0022): an odd row is left out alone, with its code.
const warningNoteRowSchema = z.object({
  Date: z.string(),
  SecuritiesCompanyCode: z.string(),
  AccumulationSituation: z.string(),
})
const warningNoteSchema = z.array(z.unknown())

/** A row's code, if it has one that reads as text. */
const rowCode = (row: unknown) =>
  typeof row === 'object' &&
  row !== null &&
  'SecuritiesCompanyCode' in row &&
  (typeof row.SecuritiesCompanyCode === 'string' || typeof row.SecuritiesCompanyCode === 'number')
    ? String(row.SecuritiesCompanyCode).trim()
    : ''

/**
 * A blank row, as TPEx's lists put on a quiet day: the code field there, as blank text. A row
 * without the field (renamed) or not an object is not blank; it is read, and fails to be reported.
 */
const blankRow = (row: unknown) =>
  typeof row === 'object' &&
  row !== null &&
  'SecuritiesCompanyCode' in row &&
  typeof row.SecuritiesCompanyCode === 'string' &&
  row.SecuritiesCompanyCode.trim() === ''

export function normalizeTpexAttentionWarnings(rows: readonly unknown[]): AttentionWarningList {
  const fail = failer('warning-note')
  const { rows: warnings, skipped } = readEach(
    rows.filter((row) => !blankRow(row)),
    (raw): AttentionWarning => {
      const parsed = warningNoteRowSchema.safeParse(raw)
      if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'row')
      const row = parsed.data
      return {
        id: idFor('otc', row.SecuritiesCompanyCode.trim(), fail),
        listed: /^\d{8}$/.test(row.Date)
          ? `${row.Date.slice(0, 4)}-${row.Date.slice(4, 6)}-${row.Date.slice(6)}`
          : fail(`date ${row.Date}`),
        situation: plainText(row.AccumulationSituation),
      }
    },
    { source: TPEX_SOURCE, list: 'tpex_trading_warning_note', venue: 'otc', codeOf: rowCode },
  )
  // Rows are dated one by one; an empty list says nothing about its day.
  const date =
    warnings
      .map((w) => w.listed)
      .toSorted()
      .at(-1) ?? null
  return { date, warnings, skipped }
}

/** The latest 注意累計 list (data-sources §14). */
export async function fetchTpexAttentionWarnings(
  signal?: AbortSignal,
): Promise<AttentionWarningList> {
  const rows = await requestJson(`${TPEX_OPENAPI}/tpex_trading_warning_note`, warningNoteSchema, {
    source: TPEX_SOURCE,
    signal,
    limiter: tpexLimiter,
  })
  return normalizeTpexAttentionWarnings(rows)
}

const slashed = (date: string) => date.replaceAll('-', '/')

function fetchPage(name: 'attention' | 'disposal', from: string, to: string, signal?: AbortSignal) {
  const url = `https://www.tpex.org.tw/www/zh-tw/bulletin/${name}?startDate=${slashed(from)}&endDate=${slashed(to)}&response=json`
  return requestJson(url, bulletinSchema, { source: TPEX_SOURCE, signal, limiter: tpexLimiter })
}

/** Attention announcements made from `from` to `to` (`YYYY-MM-DD`). */
export async function fetchTpexAttention(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<ReadRows<AttentionNotice>> {
  return normalizeTpexAttention(await fetchPage('attention', from, to, signal))
}

/**
 * Dispositions whose period overlaps `from`–`to`, including ones announced today that start on
 * the next trading day.
 */
export async function fetchTpexDispositions(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<ReadRows<Disposition>> {
  return normalizeTpexDispositions(await fetchPage('disposal', from, to, signal))
}
