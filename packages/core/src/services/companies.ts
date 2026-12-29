import { fetchTpexReports } from '../data/sources/tpex/company-reports'
import { fetchTpexValuationDay } from '../data/sources/tpex/fundamentals'
import { fetchTpexListings } from '../data/sources/tpex/listings'
import { fetchTpexShares } from '../data/sources/tpex/shares'
import { fetchTwseReports } from '../data/sources/twse/company-reports'
import { fetchTwseValuationDay } from '../data/sources/twse/fundamentals'
import { fetchTwseListings } from '../data/sources/twse/listings'
import { fetchTwseShares } from '../data/sources/twse/shares'
import type { CompanyEarnings, CompanyReport } from '../domain/fundamentals'
import type { InstrumentId } from '../domain/instrument'
import type { ListingVenue } from '../domain/market-day'

/** What is told of every company of one exchange at once (data-sources §20). */

export const fetchCompanyReports = (
  venue: ListingVenue,
  signal?: AbortSignal,
): Promise<CompanyReport[]> => (venue === 'tse' ? fetchTwseReports : fetchTpexReports)(signal)

export const fetchListings = (venue: ListingVenue, signal?: AbortSignal) =>
  (venue === 'tse' ? fetchTwseListings : fetchTpexListings)(signal)

const DAY_MS = 86_400_000
/** Longer than any holiday: the market was shut for eleven days at the Lunar New Year of 2023. */
const LONGEST_CLOSED_DAYS = 14

/**
 * The latest valuations on or before `date` with the shares of that very day: TWSE's two tables
 * need not come out together in the evening, and one is of no use without the other.
 */
async function valuationsBy(venue: ListingVenue, date: string, signal?: AbortSignal) {
  const [fetchDay, fetchShares] =
    venue === 'tse'
      ? [fetchTwseValuationDay, fetchTwseShares]
      : [fetchTpexValuationDay, fetchTpexShares]
  for (let back = 0; back <= LONGEST_CLOSED_DAYS; back++) {
    const day = new Date(Date.parse(`${date}T00:00:00Z`) - back * DAY_MS)
    if (day.getUTCDay() % 6 === 0) continue
    const on = day.toISOString().slice(0, 10)
    // One after another: the first there is ends it.
    const rows = await fetchDay(on, signal)
    const shares = rows && (await fetchShares(on, signal))
    if (shares) return { rows, shares }
  }
  throw new Error(`no valuations of ${venue} by ${date}`)
}

/** By company, the EPS its P/E was worked out from (`null` for a loss) and its shares. */
async function epsBy(venue: ListingVenue, before: string, signal?: AbortSignal) {
  const { rows, shares } = await valuationsBy(venue, before, signal)
  const eps = new Map<InstrumentId, { quarter: string; eps: number | null }>()
  for (const [id, { pe, close, quarter }] of rows) {
    // 上櫃 gives the P/E without the price.
    const price = close ?? shares.get(id)?.close
    if (quarter === null) continue
    if (pe === null) eps.set(id, { quarter, eps: null })
    // Not traded that day: no price to work it out from.
    else if (pe > 0 && price) eps.set(id, { quarter, eps: price / pe })
  }
  return { eps, shares }
}

/**
 * Past this a split, a reduction or many new shares has changed what one of them earns. A sixth of
 * the companies have some 5% more or less than a year before, for reasons that hardly matter.
 */
const SAME_SHARES = 0.1

const yearBeforeQuarter = (quarter: string) =>
  `${Number(quarter.slice(0, 4)) - 1}${quarter.slice(4)}`

/**
 * Every company's EPS of the last four quarters, and of the four before: nobody publishes the two
 * for a whole market, but both exchanges have the P/E of any day (data-sources §20). `date`: by
 * when. Only the same quarter of two years is compared, as while reports come in one company may
 * be a quarter ahead of where it was a year ago.
 */
export async function fetchCompanyEarnings(
  venue: ListingVenue,
  date: string,
  signal?: AbortSignal,
): Promise<CompanyEarnings[]> {
  // A 29th of February has no year before: `Date` reads it as the 1st of March.
  const ago = new Date(`${date}T00:00:00Z`)
  ago.setUTCFullYear(ago.getUTCFullYear() - 1)
  const [now, before] = await Promise.all([
    epsBy(venue, date, signal),
    epsBy(venue, ago.toISOString().slice(0, 10), signal),
  ])
  const sameShares = (id: InstrumentId) => {
    const [own, then] = [now, before].map(({ shares }) => shares.get(id)?.shares)
    return !!own && !!then && Math.abs(own / then - 1) <= SAME_SHARES + 1e-9
  }
  return [...now.eps].map(([id, { quarter, eps }]) => {
    const then = before.eps.get(id)
    return {
      id,
      quarter,
      eps,
      before: then?.quarter === yearBeforeQuarter(quarter) ? { eps: then.eps } : null,
      sameShares: sameShares(id),
    }
  })
}
