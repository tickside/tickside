// Shared reading of TWSE's and TPEx's announcement tables (注意、處置; data-sources §14): both
// answer `fields` plus rows of cells, with ROC dates and the measures written out in Chinese.

import { instrumentId, type InstrumentId, type Venue } from '../../domain/instrument'
import type { SkippedRow } from '../../domain/skipped-row'
import { isSourceError } from '../http/errors'
import { reportSkippedRow } from '../http/skipped-rows'

/** A table cell as the exchanges send it: text or a number; anything else reads as text. */
export type Cell = unknown

/** The id for an exchange's code; a code the id grammar rejects calls `fail`. */
export function idFor(venue: Venue, code: string, fail: (message: string) => never): InstrumentId {
  try {
    return instrumentId(venue, code)
  } catch {
    return fail(`code ${code}`)
  }
}

/** One row, read by column key. */
export type Row<K extends string> = (key: K) => string

/**
 * Rows read by the keys of `columns` (key → the exchange's field name). Columns are found by
 * name, not position, so a reordered table still reads; a missing one calls `fail`. Rows without
 * a `code` are dropped: TPEx answers a day with no new disposition with a row reading
 * 「本日無處置資料」 and every other cell blank (data-sources §14).
 */
export function readColumns<K extends string>(
  fields: readonly string[],
  rows: readonly (readonly Cell[])[],
  columns: Record<K | 'code', string>,
  fail: (message: string) => never,
): Row<K | 'code'>[] {
  const index = new Map<string, number>()
  for (const [key, name] of Object.entries(columns)) {
    const at = fields.findIndex((field) => field.trim() === name)
    if (at < 0) fail(`no column ${name}`)
    index.set(key, at)
  }
  const codeAt = index.get('code') ?? -1
  return (
    rows
      // TPEx's placeholder: the code cell is there, as blank text. A code cell that is missing,
      // null or of another type is not a placeholder: that row goes on to be read, and fails
      // there to be reported (ADR 0022), rather than vanish here.
      .filter((row) => !(typeof row[codeAt] === 'string' && row[codeAt].trim() === ''))
      .map(
        (row): Row<K | 'code'> =>
          (key) =>
            cellText(row[index.get(key) ?? -1]),
      )
  )
}

const cellText = (cell: Cell) =>
  typeof cell === 'string' || typeof cell === 'number' ? String(cell).trim() : ''

/** A list read row by row: the rows read, and the ones left out (ADR 0022). */
export interface ReadRows<T> {
  rows: T[]
  skipped: SkippedRow[]
}

/**
 * Each row through `read`; a row it rejects (`fail`, a `SourceError`) is left out and reported,
 * with the instrument when its code reads, and the others stand (ADR 0022: one stock's odd date
 * must not hide every other stock's disposition). When no row reads, the first error goes up: the
 * table changed shape. Anything else thrown is a bug and goes up.
 */
export function readEach<R, T>(
  rows: readonly R[],
  read: (row: R) => T,
  context: { source: string; list: string; venue: Venue; codeOf: (row: R) => string },
): ReadRows<T> {
  const result: ReadRows<T> = { rows: [], skipped: [] }
  let first: unknown
  for (const row of rows) {
    try {
      result.rows.push(read(row))
    } catch (error) {
      if (!isSourceError(error)) throw error
      first ??= error
      let id: InstrumentId | undefined
      try {
        id = instrumentId(context.venue, context.codeOf(row))
      } catch {
        id = undefined
      }
      const skipped: SkippedRow = {
        source: context.source,
        list: context.list,
        reason: error.message,
        ...(id ? { id } : {}),
      }
      result.skipped.push(skipped)
    }
  }
  // No row reads at all: the table changed, not one row. It fails whole, as a missing column does.
  if (rows.length > 0 && result.rows.length === 0) throw first
  for (const skipped of result.skipped) reportSkippedRow(skipped)
  return result
}

/**
 * A criterion as the exchange words it, one per line: TPEx separates several with `<br>`, and
 * both end some with 「。」.
 */
export function plainText(text: string): string {
  return text
    .split(/<br\s*\/?>|\n/i)
    .map((line) => line.trim().replace(/。$/, ''))
    .filter((line) => line !== '')
    .join('\n')
}

/** `115/12/09` or `115.12.09` → `2026-12-09`; `null` if malformed. */
export function rocDate(text: string): string | null {
  const match = /^(\d{2,3})[/.](\d{1,2})[/.](\d{1,2})$/.exec(text.trim())
  if (!match) return null
  const [, year, month, day] = match
  return `${Number(year) + 1911}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`
}

/** `115/12/10～115/12/16` (TWSE) or `115/12/10~115/12/18` (TPEx); `null` without two dates. */
export function rocPeriod(text: string): { from: string; to: string } | null {
  const [start, end, ...rest] = text.split(/[~～]/)
  if (start === undefined || end === undefined || rest.length > 0) return null
  const from = rocDate(start)
  const to = rocDate(end)
  return from && to ? { from, to } : null
}

const DIGITS: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}

/** `二` → 2, `十` → 10, `四十五` → 45, `二十` → 20, `25` → 25 (full-width too); `null` otherwise. */
export function smallNumber(text: string): number | null {
  const ascii = text.replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10))
  if (/^\d+$/.test(ascii)) return Number(ascii)
  const match = /^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(text)
  if (!match || text === '') return null
  const [, tens, ten, ones] = match
  if (!ten) return tens && !ones ? DIGITS[tens]! : null
  return (tens ? DIGITS[tens]! : 1) * 10 + (ones ? DIGITS[ones]! : 0)
}

/**
 * The matching interval a disposition's full text states: TWSE「約每二分鐘撮合一次」、
 * 「約每四十五分鐘」, TPEx「約每2分鐘撮合一次」. `null` when it does not say, or names two
 * different intervals: a convertible bond's text also gives its underlying stock's, and a revised
 * notice the old and the new one, in no fixed order (data-sources §14).
 */
export function matchEveryMinutes(text: string): number | null {
  const values = new Set(
    [...text.matchAll(/每([0-9０-９一二三四五六七八九十]{1,4})分鐘/g)].map(([, n]) =>
      smallNumber(n!),
    ),
  )
  return values.size === 1 ? [...values][0]! : null
}
