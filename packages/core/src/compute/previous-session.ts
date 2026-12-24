import { parseInstrumentId, venueOf, type InstrumentId } from '../domain/instrument'
import type { DayChanges, ListingVenue } from '../domain/market-day'
import type { Quote } from '../domain/quote'

const SHARES_PER_LOT = 1000

export interface FilledQuotes {
  /** The same members in the same order. */
  quotes: Quote[]
  /** Those that had no price and now show the day's. */
  filled: InstrumentId[]
  /** Those that traded on the day, but whose change the exchange does not state; left as they were. */
  notCompared: InstrumentId[]
}

/**
 * Gives the quotes without a price the close and change of an earlier `days`. Yahoo clears a
 * stock's price before the open, some earlier than others (data-sources §1.3), so a group read
 * then would be part yesterday, part nothing. A quote that has a price keeps it.
 */
export function fillFromDay(
  quotes: readonly Quote[],
  days: Partial<Record<ListingVenue, DayChanges>>,
): FilledQuotes {
  const filled: InstrumentId[] = []
  const notCompared: InstrumentId[] = []
  const result = quotes.map((quote) => {
    const venue = venueOf(quote.id)
    if (quote.price !== null || (venue !== 'tse' && venue !== 'otc')) return quote
    const day = days[venue]?.get(parseInstrumentId(quote.id).code)
    if (!day) return quote
    if (day.change === null) {
      notCompared.push(quote.id)
      return quote
    }
    filled.push(quote.id)
    return {
      ...quote,
      price: day.close,
      // Off the exchange's own change, so without the float noise of the subtraction.
      prevClose: Number((day.close - day.change).toFixed(4)),
      volume: Math.trunc(day.volume / SHARES_PER_LOT),
      // The quote's own are for the session to come.
      open: null,
      high: null,
      low: null,
      limitUp: null,
      limitDown: null,
      bids: [],
      asks: [],
    }
  })
  return { quotes: result, filled, notCompared }
}
