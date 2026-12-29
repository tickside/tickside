import { z } from 'zod/mini'

import { instrumentId, type InstrumentId } from '../../domain/instrument'
import { isCommonStockCode, type ListingVenue } from '../../domain/market-day'
import { SourceError } from '../http/errors'

import { cellNumber } from './roc-date'

/**
 * The shares each company had on a day in the past (data-sources §20): TWSE has them beside the
 * foreign holdings, TPEx beside the day's closes.
 */
const cells = z.array(z.array(z.union([z.string(), z.number()])))
export const sharesSchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  // TWSE's, and TPEx's.
  fields: z.optional(z.array(z.string())),
  data: z.optional(cells),
  tables: z.optional(z.array(z.object({ fields: z.array(z.string()), data: cells }))),
})

export interface SharesOfDay {
  shares: number
  /** Where the table has it, and it traded. */
  close: number | null
}

/** `null` when the exchange has none for `date`. */
export function normalizeShares(
  venue: ListingVenue,
  response: z.infer<typeof sharesSchema>,
  date: string,
  { source, list }: { source: string; list: string },
): Map<InstrumentId, SharesOfDay> | null {
  // A day not out yet is 「查詢日期大於可查詢最大日期」 here, unlike in TWSE's other tables.
  if (/沒有符合條件的資料|大於可查詢最大日期/.test(response.stat)) return null
  if (response.stat.toLowerCase() !== 'ok') {
    throw new SourceError('upstream', source, `${list} stat ${response.stat}`)
  }
  const { fields = [], data = [] } = response.tables?.[0] ?? response
  if (data.length === 0) return null
  if (response.date !== date.replaceAll('-', '')) {
    throw new SourceError('schema', source, `${list} ${date} answered for ${response.date}`)
  }
  const columnOf = (name: string) => {
    const at = fields.findIndex((field) => field.includes(name))
    if (at < 0) throw new SourceError('schema', source, `${list} ${date} has no ${name}`)
    return at
  }
  const [code, shares] = [columnOf('代號'), columnOf('發行股數')]
  const close = fields.findIndex((field) => field.trim() === '收盤')
  return new Map(
    data.flatMap((row) => {
      const [own, count] = [String(row[code]).trim(), cellNumber(String(row[shares]))]
      if (!isCommonStockCode(own) || !count) return []
      const price = close < 0 ? null : cellNumber(String(row[close]))
      return [[instrumentId(venue, own), { shares: count, close: price }] as const]
    }),
  )
}
