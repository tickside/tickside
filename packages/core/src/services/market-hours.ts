import type { Candle } from '../domain/candle'
import type { InstrumentId } from '../domain/instrument'
import type { HolidayCalendar } from '../domain/market'

import { latestMarketDay } from './market-days'
import { fetchWholeMarket, listCommonStocks, type MarketFetchProgress } from './market-seed'

/**
 * The last three months or so of 60-minute bars of both exchanges' common stocks, as traded; the
 * most traded first. Some 12 seconds (data-sources §2.1).
 */
export async function fetchMarketHours({
  holidays,
  now = new Date(),
  signal,
  onProgress,
}: {
  holidays?: HolidayCalendar
  now?: Date
  signal?: AbortSignal
  onProgress?: (progress: MarketFetchProgress) => void
}): Promise<Map<InstrumentId, readonly Candle[]>> {
  const { stocks } = await listCommonStocks(latestMarketDay(now, holidays), holidays, signal)
  const all = new Map<InstrumentId, readonly Candle[]>()
  await fetchWholeMarket(stocks, '60m', {
    signal,
    onBatch: (batch, progress) => {
      for (const { stock, bars } of batch) all.set(stock.id, bars)
      onProgress?.(progress)
    },
  })
  return all
}
