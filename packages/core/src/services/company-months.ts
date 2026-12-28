import { fetchTpexMonthlyRevenue } from '../data/sources/tpex/monthly-revenue'
import { fetchTwseMonthlyRevenue } from '../data/sources/twse/monthly-revenue'
import type { CompanyMonth } from '../domain/fundamentals'
import type { ListingVenue } from '../domain/market-day'

/** Every company of one exchange with its industry and latest monthly revenue. */
export const fetchCompanyMonths = (
  venue: ListingVenue,
  signal?: AbortSignal,
): Promise<CompanyMonth[]> =>
  (venue === 'tse' ? fetchTwseMonthlyRevenue : fetchTpexMonthlyRevenue)(signal)
