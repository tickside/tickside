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
 * The latest institutional totals the exchange has: today's once published, otherwise the
 * previous trading day's. Queried without a date, both exchanges answer with nothing until the
 * day's figures are out (TWSE still had none at 14:21, TPEx had them at 15:11), so during the
 * session this falls back instead of showing no data. `null` only when neither day has any.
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
