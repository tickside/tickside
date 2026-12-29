import type { Valuation } from '../../domain/fundamentals'
import { instrumentId, type InstrumentId } from '../../domain/instrument'
import { isCommonStockCode, type ListingVenue } from '../../domain/market-day'
import { SourceError } from '../http/errors'

import { cellNumber } from './roc-date'

/** Of a day in the past, with what its P/E was worked out from. */
export interface DatedValuation extends Valuation {
  /** 上櫃's table has none. */
  close: number | null
  /** The latest quarter in the P/E, `YYYY-Qn`. */
  quarter: string | null
}

/** 「114/3」 or 「114Q3」. */
function quarterOf(cell: string): string | null {
  const [, year, quarter] = /^\s*(\d{2,3})\D(\d)\s*$/.exec(cell) ?? []
  return year ? `${Number(year) + 1911}-Q${quarter}` : null
}

/** Both exchanges' table of a day's valuations: the same figures in another order. */
export function readValuations(
  venue: ListingVenue,
  date: string,
  { source, list }: { source: string; list: string },
  table: {
    fields?: readonly string[] | undefined
    data?: readonly (readonly (string | number)[])[] | undefined
  },
): Map<InstrumentId, DatedValuation> {
  const columnOf = (name: string) => {
    const at = table.fields?.findIndex((field) => field.startsWith(name)) ?? -1
    if (at < 0) throw new SourceError('schema', source, `${list} ${date} has no ${name}`)
    return at
  }
  const code = table.fields?.findIndex((field) => field.endsWith('代號')) ?? -1
  if (code < 0) throw new SourceError('schema', source, `${list} ${date} has no codes`)
  const [pe, pb, dividend, report] = [
    columnOf('本益比'),
    columnOf('股價淨值比'),
    columnOf('殖利率'),
    columnOf('財報年/季'),
  ]
  const close = table.fields?.indexOf('收盤價') ?? -1
  const result = new Map<InstrumentId, DatedValuation>()
  for (const row of table.data ?? []) {
    const own = String(row[code] ?? '').trim()
    if (!isCommonStockCode(own)) continue
    const number = (at: number) => cellNumber(String(row[at] ?? ''))
    const dividendYield = number(dividend)
    result.set(instrumentId(venue, own), {
      pe: number(pe),
      pb: number(pb),
      dividendYield: dividendYield === null ? null : dividendYield / 100,
      date,
      close: close < 0 ? null : number(close),
      quarter: quarterOf(String(row[report] ?? '')),
    })
  }
  return result
}
