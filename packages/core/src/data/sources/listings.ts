import { instrumentId, type InstrumentId } from '../../domain/instrument'
import { isCommonStockCode, type ListingVenue } from '../../domain/market-day'
import { cellNumber } from './roc-date'

/** A company on its exchange, halted ones included, which the daily reports leave out. */
export interface Listing {
  id: InstrumentId
  venue: ListingVenue
  code: string
  /** First day on this exchange; before it the stock traded elsewhere, by other rules. */
  since: string
  /** Common shares issued. */
  shares: number | null
  /** 實收資本額, NT$. */
  capital: number | null
}

/** `rows`: code and `YYYYMMDD`. Common stocks only; one whose date cannot be read is left out. */
export function listingsOf(
  venue: ListingVenue,
  rows: readonly {
    code: string
    since: string
    shares?: string | null | undefined
    capital?: string | null | undefined
  }[],
): Listing[] {
  return rows.flatMap((row): Listing[] => {
    const code = row.code.trim()
    const date = /^(\d{4})(\d{2})(\d{2})$/.exec(row.since.trim())
    if (!isCommonStockCode(code) || !date) return []
    return [
      {
        id: instrumentId(venue, code),
        venue,
        code,
        since: `${date[1]}-${date[2]}-${date[3]}`,
        // None is what a company between two registrations is given, not a size.
        shares: cellNumber(row.shares ?? undefined) || null,
        capital: cellNumber(row.capital ?? undefined) || null,
      },
    ]
  })
}
