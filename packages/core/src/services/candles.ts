import { realignFuturesNights } from '../compute/futures-night'
import { fetchYahooCandles } from '../data/sources/yahoo/chart'
import type { Candle, CandlePeriod } from '../domain/candle'
import type { InstrumentId } from '../domain/instrument'
import type { HolidayCalendar } from '../domain/market'

export interface CandleOptions {
  signal?: AbortSignal
  /** Taiwan holidays; futures night bars are redated with them (compute/futures-night.ts). */
  futuresHolidays?: HolidayCalendar
}

/** OHLCV bars with futures night sessions on the trading day they started. */
export async function fetchCandles(
  ids: readonly InstrumentId[],
  period: CandlePeriod,
  { signal, futuresHolidays = new Set() }: CandleOptions = {},
): Promise<Partial<Record<InstrumentId, Candle[]>>> {
  return realignFuturesNights(await fetchYahooCandles(ids, period, signal), period, futuresHolidays)
}
