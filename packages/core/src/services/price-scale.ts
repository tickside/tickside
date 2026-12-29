import type { ScaleSources } from '../compute/price-scale'
import { fetchTpexShareChanges } from '../data/sources/tpex/market-day'
import { fetchTwseShareChanges } from '../data/sources/twse/market-day'
import { fetchYahooDividends } from '../data/sources/yahoo/fundamentals'
import { parseInstrumentId, type InstrumentId } from '../domain/instrument'
import { taipeiDate } from '../domain/market'
import { listingVenueOf, type ListingVenue, type PriceAdjustment } from '../domain/market-day'

/** Before the first the exchanges have. */
const ALWAYS = '2000-01-01'

/**
 * Every capital reduction, par value change and split of an exchange since `from`, or as far back
 * as it has them. They are few, change by one now and then, and hold for all of its securities.
 */
export function fetchShareChanges(
  venue: ListingVenue,
  { from = ALWAYS, now = new Date() }: { from?: string; now?: Date } = {},
  signal?: AbortSignal,
): Promise<PriceAdjustment[]> {
  const span = { from, to: taipeiDate(now) }
  return venue === 'tse' ? fetchTwseShareChanges(span, signal) : fetchTpexShareChanges(span, signal)
}

/**
 * What one security's prices are adjusted by, without the exchange's ex-dividend reports, which
 * take minutes: new shares sold to the holders are then not adjusted for. `null` for what has
 * nothing to adjust or no source for it.
 */
export async function fetchScaleSources(
  id: InstrumentId,
  sharesOf: (venue: ListingVenue) => Promise<readonly PriceAdjustment[]>,
  signal?: AbortSignal,
): Promise<ScaleSources | null> {
  const venue = listingVenueOf(id)
  if (!venue) return null
  const { code } = parseInstrumentId(id)
  const [{ payouts }, changes] = await Promise.all([
    fetchYahooDividends(id, signal),
    sharesOf(venue),
  ])
  return { record: null, changes: changes.filter((event) => event.code === code), payouts }
}
