import type { Candle } from '@tickside/core/domain/candle'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import { LISTING_VENUES, type ListingVenue } from '@tickside/core/domain/market-day'
import { fetchMarketHours } from '@tickside/core/services/market-hours'
import type { MarketFetchProgress, VenueFailures } from '@tickside/core/services/market-seed'

/** An exchange's hourly bars, and when they were asked for. */
interface VenueHours {
  bars: ReadonlyMap<InstrumentId, readonly Candle[]>
  at: number
}

export interface KeptHours {
  of: Partial<Record<ListingVenue, VenueHours>>
  /** Why an exchange has none, or still those of before. */
  failures: VenueFailures
}

/**
 * The hourly bars after `before`: only of the exchanges that failed or whose bars are no longer
 * good, or of both when that is neither. Those that fail keep the bars there were.
 */
export async function renewHours(
  before: KeptHours | undefined,
  {
    isGood,
    holidays,
    signal,
    onProgress,
  }: {
    /** Whether bars asked for at `at` will do. */
    isGood: (at: number) => boolean
    holidays: HolidayCalendar
    signal: AbortSignal
    onProgress: (progress: MarketFetchProgress) => void
  },
): Promise<KeptHours> {
  const due = LISTING_VENUES.filter((venue) => {
    const kept = before?.of[venue]
    return !kept || before?.failures[venue] !== undefined || !isGood(kept.at)
  })
  const venues = due.length > 0 ? due : LISTING_VENUES
  const at = Date.now()
  const { bars, failures } = await fetchMarketHours({ venues, holidays, signal, onProgress })
  const of = { ...before?.of }
  for (const venue of venues) {
    if (failures[venue] !== undefined) continue
    of[venue] = { at, bars: new Map([...bars].filter(([id]) => venueOf(id) === venue)) }
  }
  return { of, failures }
}
