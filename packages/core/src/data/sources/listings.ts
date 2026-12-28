import { instrumentId, type InstrumentId } from '../../domain/instrument'
import { isCommonStockCode, type ListingVenue } from '../../domain/market-day'

/** A company on its exchange, halted ones included, which the daily reports leave out. */
export interface Listing {
  id: InstrumentId
  venue: ListingVenue
  code: string
  /** First day on this exchange; before it the stock traded elsewhere, by other rules. */
  since: string
}

/** `rows`: code and `YYYYMMDD`. Common stocks only; one whose date cannot be read is left out. */
export function listingsOf(
  venue: ListingVenue,
  rows: readonly { code: string; since: string }[],
): Listing[] {
  return rows.flatMap((row): Listing[] => {
    const code = row.code.trim()
    const date = /^(\d{4})(\d{2})(\d{2})$/.exec(row.since.trim())
    if (!isCommonStockCode(code) || !date) return []
    return [
      { id: instrumentId(venue, code), venue, code, since: `${date[1]}-${date[2]}-${date[3]}` },
    ]
  })
}
