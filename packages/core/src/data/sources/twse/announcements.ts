import { z } from 'zod/mini'

import type {
  AttentionNotice,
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
  type ReadRows,
  type Row,
  rocDate,
  rocPeriod,
} from '../announcement-table'
import { TWSE_SOURCE, twseLimiter } from './client'

// docs/research/data-sources.md §14: TWSE's RWD announcement pages, filtered by a date range.
const tableSchema = z.object({
  stat: z.string(),
  title: z.optional(z.nullable(z.string())),
  fields: z.optional(z.array(z.string())),
  // Cells are read as text one row at a time: a row with an odd cell is left out on its own
  // (ADR 0022), not the whole table.
  data: z.optional(z.array(z.array(z.unknown()))),
})

export type TwseAnnouncementResponse = z.infer<typeof tableSchema>
export { tableSchema as twseAnnouncementSchema }

/** TWSE's answer when a range has nothing (it also answers `OK` with no rows). */
const NO_DATA = '沒有符合條件的資料'

function failer(page: string) {
  return (message: string): never => {
    throw new SourceError('schema', TWSE_SOURCE, `announcement/${page} ${message}`)
  }
}

/** Each row through `read`, one at a time: a row it cannot read is left out and reported. */
function eachRow<K extends string, T>(
  rows: Row<K | 'code'>[],
  page: string,
  read: (cell: Row<K | 'code'>) => T,
): ReadRows<T> {
  return readEach(rows, read, {
    source: TWSE_SOURCE,
    list: `announcement/${page}`,
    venue: 'tse',
    codeOf: (cell) => cell('code'),
  })
}

function rowsOf(response: TwseAnnouncementResponse, page: string) {
  if (response.stat.includes(NO_DATA)) return null
  if (response.stat !== 'OK') {
    throw new SourceError('upstream', TWSE_SOURCE, `announcement/${page} stat ${response.stat}`)
  }
  const rows = response.data ?? []
  return rows.length === 0 ? null : { fields: response.fields ?? [], rows }
}

/** One row per announcement; a security announced on two days has two rows. */
export function normalizeTwseAttention(
  response: TwseAnnouncementResponse,
): ReadRows<AttentionNotice> {
  const table = rowsOf(response, 'notice')
  if (!table) return { rows: [], skipped: [] }
  const fail = failer('notice')
  const columns = { code: '證券代號', reason: '注意交易資訊', date: '日期' }
  return eachRow(readColumns(table.fields, table.rows, columns, fail), 'notice', (cell) => ({
    id: idFor('tse', cell('code'), fail),
    announced: rocDate(cell('date')) ?? fail(`date ${cell('date')}`),
    reason: plainText(cell('reason')),
  }))
}

export function normalizeTwseDispositions(
  response: TwseAnnouncementResponse,
): ReadRows<Disposition> {
  const table = rowsOf(response, 'punish')
  if (!table) return { rows: [], skipped: [] }
  const fail = failer('punish')
  const columns = {
    announced: '公布日期',
    code: '證券代號',
    reason: '處置條件',
    period: '處置起迄時間',
    measure: '處置措施',
    detail: '處置內容',
  }
  return eachRow(readColumns(table.fields, table.rows, columns, fail), 'punish', (cell) => ({
    id: idFor('tse', cell('code'), fail),
    // Some rows mark the date with a leading ＊ (`*115/12/16`, 2026-12-16, on a row announced
    // that day; TWSE does not say what it marks). The date after it is the row's.
    announced:
      rocDate(cell('announced').replace(/^\s*[*＊]/, '')) ?? fail(`date ${cell('announced')}`),
    ...(rocPeriod(cell('period')) ?? fail(`period ${cell('period')}`)),
    measure: cell('measure'),
    reason: plainText(cell('reason')),
    matchEveryMinutes: matchEveryMinutes(cell('detail')),
  }))
}

/** `115年12月10日` → `2026-12-10`; `null` if the text has no such date. */
function rocTitleDate(text: string): string | null {
  const match = /(\d{2,3})年(\d{1,2})月(\d{1,2})日/.exec(text)
  return match ? rocDate(`${match[1]}/${match[2]}/${match[3]}`) : null
}

/**
 * The 注意累計 list. Only the latest list is served (a `date` is ignored); its trading day is
 * in the title (「115年12月10日 公布注意累計次數…」), not in the rows, so an empty list is
 * dated too when the title is there.
 */
export function normalizeTwseAttentionWarnings(
  response: TwseAnnouncementResponse,
): AttentionWarningList {
  const fail = failer('notetrans')
  const date = rocTitleDate(response.title ?? '')
  const table = rowsOf(response, 'notetrans')
  if (!table) return { date, warnings: [], skipped: [] }
  const listed = date ?? fail(`title ${response.title}`)
  const columns = { code: '證券代號', situation: '近期達本公司「公布注意交易資訊」標準之情形' }
  const { rows, skipped } = eachRow(
    readColumns(table.fields, table.rows, columns, fail),
    'notetrans',
    (cell) => ({
      id: idFor('tse', cell('code'), fail),
      listed,
      situation: plainText(cell('situation')),
    }),
  )
  return { date, warnings: rows, skipped }
}

/** The latest 注意累計 list (data-sources §14). */
export async function fetchTwseAttentionWarnings(
  signal?: AbortSignal,
): Promise<AttentionWarningList> {
  const url = 'https://www.twse.com.tw/rwd/zh/announcement/notetrans?response=json'
  return normalizeTwseAttentionWarnings(
    await requestJson(url, tableSchema, { source: TWSE_SOURCE, signal, limiter: twseLimiter }),
  )
}

const compact = (date: string) => date.replaceAll('-', '')

function fetchPage(name: 'notice' | 'punish', from: string, to: string, signal?: AbortSignal) {
  const url = `https://www.twse.com.tw/rwd/zh/announcement/${name}?startDate=${compact(from)}&endDate=${compact(to)}&response=json`
  return requestJson(url, tableSchema, { source: TWSE_SOURCE, signal, limiter: twseLimiter })
}

/** Attention announcements made from `from` to `to` (`YYYY-MM-DD`), warrants included. */
export async function fetchTwseAttention(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<ReadRows<AttentionNotice>> {
  return normalizeTwseAttention(await fetchPage('notice', from, to, signal))
}

/**
 * Dispositions whose period overlaps `from`–`to`, including ones announced today that start
 * on the next trading day.
 */
export async function fetchTwseDispositions(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<ReadRows<Disposition>> {
  return normalizeTwseDispositions(await fetchPage('punish', from, to, signal))
}
