import type { Candle } from '../domain/candle'
import { venueOf, type InstrumentId } from '../domain/instrument'
import { MARKETS, zonedClock, type HolidayCalendar } from '../domain/market'
import { LISTING_VENUES, type ListingVenue } from '../domain/market-day'
import { isTaiwanTradingDate, previousTaiwanTradingDate } from '../domain/publication'

import { latestMarketDay } from './market-days'
import {
  fetchWholeMarket,
  listCommonStocks,
  type MarketFetchProgress,
  type VenueFailures,
} from './market-seed'

export interface MarketHours {
  bars: ReadonlyMap<InstrumentId, readonly Candle[]>
  failures: VenueFailures
}

/**
 * The last three months or so of 60-minute bars of both exchanges' common stocks, as traded; the
 * most traded first. Some 12 seconds (data-sources §2.1). One exchange in trouble does not hold up
 * the other.
 */
export async function fetchMarketHours({
  holidays,
  now = new Date(),
  venues = LISTING_VENUES,
  signal,
  onProgress,
}: {
  holidays?: HolidayCalendar
  now?: Date
  venues?: readonly ListingVenue[]
  signal?: AbortSignal
  onProgress?: (progress: MarketFetchProgress) => void
}): Promise<MarketHours> {
  const latest = latestMarketDay(now, holidays)
  const { stocks, unlisted } = await listCommonStocks(latest, { holidays, signal, venues })
  const all = new Map<InstrumentId, readonly Candle[]>()
  const incomplete = await fetchWholeMarket(stocks, '60m', {
    signal,
    onBatch: (batch, progress) => {
      for (const { stock, bars } of batch) all.set(stock.id, bars)
      onProgress?.(progress)
    },
  })
  const failures: VenueFailures = { ...unlisted, ...incomplete }
  const whole = [...all].filter(
    ([id]) => !LISTING_VENUES.some((v) => failures[v] && venueOf(id) === v),
  )
  return { bars: new Map(whole), failures }
}

/**
 * How many days of trading bars asked for at `at` lack some of: those that were not over by then
 * and have begun by `now`. With none, they are all there is, however long ago that was.
 */
export function sessionsMissing(at: Date, now: Date, holidays?: HolidayCalendar): number {
  const { sessions, quotePadding, timeZone } = MARKETS.tse
  const { open, close } = sessions[0]!
  const [asked, today] = [zonedClock(at, timeZone), zonedClock(now, timeZone)]
  const hasBegun = isTaiwanTradingDate(today.date, holidays) && today.minutes >= open
  let day = hasBegun ? today.date : previousTaiwanTradingDate(today.date, holidays)
  let missing = 0
  while (day > asked.date || (day === asked.date && asked.minutes < close + quotePadding.after)) {
    missing++
    day = previousTaiwanTradingDate(day, holidays)
  }
  return missing
}
