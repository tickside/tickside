import { venueOf } from '@tickside/core/domain/instrument'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import { LISTING_VENUES, type ListingVenue } from '@tickside/core/domain/market-day'
import { fetchMarketHours } from '@tickside/core/services/market-hours'
import type { MarketFetchProgress, VenueFailures } from '@tickside/core/services/market-seed'
import { marketHoursDb, type VenueHours } from '@/platform/market-hours-db'

export interface KeptHours {
  of: Partial<Record<ListingVenue, VenueHours>>
  /** Why an exchange has none, or still those of before. */
  failures: VenueFailures
}

/**
 * `before` with what is saved of each exchange, by this page before or by another, where that is
 * newer and `isUsable`. What cannot be read is fetched instead.
 */
export async function withSavedHours(
  before: KeptHours | undefined,
  isUsable: (at: number) => boolean,
): Promise<KeptHours | undefined> {
  const saved = await Promise.all(
    LISTING_VENUES.map(async (venue): Promise<KeptHours['of']> => {
      try {
        const at = await marketHoursDb.at(venue)
        if (at === null || at <= (before?.of[venue]?.at ?? 0) || !isUsable(at)) return {}
        const hours = await marketHoursDb.load(venue)
        return hours ? { [venue]: hours } : {}
      } catch {
        return {}
      }
    }),
  )
  const newer: KeptHours['of'] = Object.assign({}, ...saved)
  const failures = Object.entries(before?.failures ?? {}).filter(([venue]) => !(venue in newer))
  return Object.keys(newer).length === 0
    ? before
    : { of: { ...before?.of, ...newer }, failures: Object.fromEntries(failures) }
}

/**
 * The hourly bars after `before`: asked for only of the exchanges that failed or whose bars are no
 * longer good. Those that fail keep the bars there were, and it throws only when there are none.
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
  if (before && due.length === 0) return before
  const at = Date.now()
  const { bars, failures } = await fetchMarketHours({
    venues: due,
    holidays,
    signal,
    onProgress,
  }).catch((error: unknown) => {
    if (signal.aborted || Object.keys(before?.of ?? {}).length === 0) throw error
    // Some to look at: said to be of before, and asked for again, as when one exchange fails.
    return { bars: new Map(), failures: Object.fromEntries(due.map((venue) => [venue, error])) }
  })
  const of = { ...before?.of }
  for (const venue of due) {
    if (failures[venue] !== undefined) continue
    const own = { at, bars: new Map([...bars].filter(([id]) => venueOf(id) === venue)) }
    of[venue] = own
    // Without room for them they are fetched again the next time, as good as never saved.
    marketHoursDb.save(venue, own).catch((error: unknown) => {
      console.warn('[market-hours] not saved', error)
    })
  }
  return { of, failures }
}
