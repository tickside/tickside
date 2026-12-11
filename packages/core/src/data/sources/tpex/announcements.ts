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
  rocDate,
  rocPeriod,
} from '../announcement-table'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

// docs/research/data-sources.md §14: TPEx's bulletin pages, filtered by a date range.
const bulletinSchema = z.object({
  stat: z.string(),
  tables: z.array(
    z.object({
      fields: z.array(z.string()),
      data: z.array(z.array(z.union([z.string(), z.number()]))),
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

function tableOf(response: TpexBulletinResponse, page: string) {
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', TPEX_SOURCE, `bulletin/${page} stat ${response.stat}`)
  }
  return response.tables[0] ?? failer(page)('no table')
}

/** One row per announcement; a security announced on two days has two rows. */
export function normalizeTpexAttention(response: TpexBulletinResponse): AttentionNotice[] {
  const table = tableOf(response, 'attention')
  const fail = failer('attention')
  const columns = { code: '證券代號', reason: '注意交易資訊', date: '公告日期' }
  return readColumns(table.fields, table.data, columns, fail).map((cell) => ({
    id: idFor('otc', cell('code'), fail),
    announced: rocDate(cell('date')) ?? fail(`date ${cell('date')}`),
    reason: plainText(cell('reason')),
  }))
}

export function normalizeTpexDispositions(response: TpexBulletinResponse): Disposition[] {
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
  return readColumns(table.fields, table.data, columns, fail).map((cell) => ({
    id: idFor('otc', cell('code'), fail),
    announced: rocDate(cell('announced')) ?? fail(`date ${cell('announced')}`),
    ...(rocPeriod(cell('period')) ?? fail(`period ${cell('period')}`)),
    measure: cell('measure'),
    reason: plainText(cell('reason')),
    matchEveryMinutes: matchEveryMinutes(cell('detail')),
  }))
}

// The 注意累計 list has no bulletin page; the OpenAPI serves the latest one, dated per row.
const warningNoteSchema = z.array(
  z.object({
    Date: z.string(),
    SecuritiesCompanyCode: z.string(),
    AccumulationSituation: z.string(),
  }),
)

export function normalizeTpexAttentionWarnings(
  rows: z.infer<typeof warningNoteSchema>,
): AttentionWarningList {
  const fail = failer('warning-note')
  const warnings: AttentionWarning[] = rows
    .filter((row) => row.SecuritiesCompanyCode.trim() !== '')
    .map((row) => ({
      id: idFor('otc', row.SecuritiesCompanyCode.trim(), fail),
      listed: /^\d{8}$/.test(row.Date)
        ? `${row.Date.slice(0, 4)}-${row.Date.slice(4, 6)}-${row.Date.slice(6)}`
        : fail(`date ${row.Date}`),
      situation: plainText(row.AccumulationSituation),
    }))
  // Rows are dated one by one; an empty list says nothing about its day.
  const date =
    warnings
      .map((w) => w.listed)
      .toSorted()
      .at(-1) ?? null
  return { date, warnings }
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
): Promise<AttentionNotice[]> {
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
): Promise<Disposition[]> {
  return normalizeTpexDispositions(await fetchPage('disposal', from, to, signal))
}
