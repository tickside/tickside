// Shared reading of TWSE's and TPEx's whole-market reports by stock and day (data-sources §20):
// institutional trading, foreign ownership, margin and day trades. A row that does not read fails the sheet whole
// (ADR 0022): stocks are counted by it, and one left out would pass for one nobody bought.

import { z } from 'zod/mini'

import type { ListingVenue } from '../../domain/market-day'
import type { MarketSheet, SheetId } from '../../domain/market-sheet'
import { SourceError } from '../http/errors'
import { cellNumber } from './roc-date'

const cells = z.array(z.array(z.union([z.string(), z.number()])))
/** TWSE answers one table by itself, TPEx a list of them. */
export const sheetSchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  fields: z.optional(z.array(z.string())),
  data: z.optional(cells),
  tables: z.optional(
    z.array(z.object({ fields: z.optional(z.array(z.string())), data: z.optional(cells) })),
  ),
})
export type SheetResponse = z.infer<typeof sheetSchema>

type Fail = (message: string) => never
/**
 * One row's figures, in the order of the names of the columns; `cell` fails without a number, and
 * `text` is what is written.
 */
export type RowReader = (
  cell: (at: number) => number,
  fail: Fail,
  text: (at: number) => string,
) => readonly number[]

export function readSheet(
  response: SheetResponse,
  { sheet, venue, date }: { sheet: SheetId; venue: ListingVenue; date: string },
  { source, list }: { source: string; list: string },
  /**
   * From the exchange's column names: where the code is, what a row gives, and how it reads.
   * `null` when they are those of a day without figures yet.
   */
  layout: (
    fields: readonly string[],
    fail: Fail,
  ) => { code: number; names: readonly string[]; read: RowReader } | null,
  /** Which of its tables, where the first is of the whole exchange. */
  table = 0,
): MarketSheet | null {
  const fail = (message: string): never => {
    throw new SourceError('schema', source, `${list} ${date} ${message}`)
  }
  // A day without a session, or not out yet, which not every list words the same.
  if (/沒有符合條件的資料|大於可查詢最大日期/.test(response.stat)) return null
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', source, `${list} stat ${response.stat}`)
  }
  const { fields = [], data = [] } = response.tables?.[table] ?? response
  if (data.length === 0) return null
  if (response.date !== date.replaceAll('-', '')) fail(`answered for ${response.date}`)
  const found = layout(fields, fail)
  if (!found) return null
  const { code, names, read } = found
  const codes: string[] = []
  const rows = data.map((row) => {
    const own = String(row[code] ?? '').trim() || fail('has a row without a code')
    codes.push(own)
    const text = (at: number) => String(row[at] ?? '')
    const cell = (at: number) => cellNumber(text(at)) ?? fail(`column ${at} of ${own}: ${text(at)}`)
    return read(cell, (message) => fail(`${own}: ${message}`), text)
  })
  const columns = Object.fromEntries(
    names.map((name, i) => [name, Float64Array.from(rows, (row) => row[i] ?? Number.NaN)]),
  )
  return { sheet, venue, date, codes, columns }
}

/** The column whose name, without its spaces, is `name`. */
export function columnNamed(fields: readonly string[], name: string, fail: Fail): number {
  const at = fields.findIndex((field) => field.replaceAll(/\s/g, '') === name)
  return at < 0 ? fail(`has no ${name}`) : at
}

/** Held over issued, which is finer than the two decimals of percent the exchanges print. */
export const ownershipOf = (held: number, issued: number, fail: Fail) =>
  issued > 0 && held >= 0 ? [held / issued] : fail(`${held} held of ${issued}`)

export const MARGIN_NAMES = [
  'balance',
  'limit',
  'marginable',
  'short',
  'shortLimit',
  'shortable',
  'offset',
]
/**
 * Both exchanges mark (註記) what is so on the next trading day, among other things: O for no more
 * bought on margin, X for no more sold short, ! for no trading at all. The limits may still be
 * printed beside X and !.
 */
export function marginRow(of: {
  balance: number
  limit: number
  short: number
  shortLimit: number
  offset: number
  note: string
}): number[] {
  const may = (limit: number, mark: string) =>
    Number(limit > 0 && !of.note.includes(mark) && !of.note.includes('!'))
  return [
    of.balance,
    of.limit,
    may(of.limit, 'O'),
    of.short,
    of.shortLimit,
    may(of.shortLimit, 'X'),
    of.offset,
  ]
}

/**
 * Shares day-traded, which both exchanges list alike in their second table. Before they are out
 * TWSE lists the stocks that may be, without a figure.
 */
export const readDayTrades = (
  response: SheetResponse,
  of: { venue: ListingVenue; date: string },
  names: { source: string; list: string },
) =>
  readSheet(
    response,
    { sheet: 'dayTrades', ...of },
    names,
    (fields, fail) => {
      const code = columnNamed(fields, '證券代號', fail)
      if (fields.length <= 3) return null
      const shares = columnNamed(fields, '當日沖銷交易成交股數', fail)
      return { code, names: ['shares'], read: (cell) => [cell(shares)] }
    },
    1,
  )
