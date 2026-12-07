import { fetchTpexInstitutionalTotals } from '../data/sources/tpex/institutional-totals'
import { fetchTwseInstitutionalTotals } from '../data/sources/twse/institutional-totals'
import type { InstitutionalTotals } from '../domain/chips'
import { taipeiDate, type HolidayCalendar } from '../domain/market'
import { previousTaiwanTradingDate } from '../domain/publication'

/** `twse` for 上市, `tpex` for 上櫃. */
export type ListingMarket = 'twse' | 'tpex'

const FETCHERS = {
  twse: fetchTwseInstitutionalTotals,
  tpex: fetchTpexInstitutionalTotals,
} as const

/**
 * The latest institutional totals the exchange has, or the previous trading day's when the latest
 * comes back empty. Without a date TWSE answers with its latest published day (verified,
 * data-sources §BFI82U); whether TPEx does the same before the day's figures are out is not
 * verified, so this guards against an empty answer during the session. `null` only when neither
 * has any.
 */
export async function fetchLatestInstitutionalTotals(
  market: ListingMarket,
  {
    now = new Date(),
    holidays,
    signal,
  }: { now?: Date; holidays?: HolidayCalendar; signal?: AbortSignal } = {},
): Promise<InstitutionalTotals | null> {
  const fetch = FETCHERS[market]
  const latest = await fetch(undefined, signal)
  if (latest) return latest
  return fetch(previousTaiwanTradingDate(taipeiDate(now), holidays), signal)
}
