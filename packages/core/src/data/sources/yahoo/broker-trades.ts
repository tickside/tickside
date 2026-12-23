import { z } from 'zod/mini'

import type { BrokerFlow, StockBrokerDay } from '../../../domain/chips'
import { toYahooSymbol, venueOf, type InstrumentId } from '../../../domain/instrument'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/chips-frontier.md §3.4. Unofficial: the resource name was found by naming
// convention. `sortBy=-date` is required, or Yahoo answers with its oldest days (2020-10).

/** 30 days work, 40 is refused [verified 2026-12-07]. */
export const BROKER_HISTORY_MAX_DAYS = 30

const volume = z.union([z.number(), z.string()])
const branchSchema = z.object({
  name: z.string(),
  buyVolK: volume,
  sellVolK: volume,
  volume: z.optional(volume),
})
/** Yahoo pads some short rankings with `{}`; the day's total is right without them (2026-12-23). */
const rankSchema = z.array(z.union([branchSchema, z.strictObject({})]))
const brokerTradesSchema = z.object({
  list: z.array(
    z.object({
      date: z.string(),
      buyerRankList: rankSchema,
      sellerRankList: rankSchema,
      totalDifferenceVolK: volume,
    }),
  ),
})
export { brokerTradesSchema as yahooBrokerTradesSchema }

function fail(message: string): never {
  throw new SourceError('schema', YAHOO_SOURCE, `brokerTrades: ${message}`)
}

const lots = (value: z.infer<typeof volume>, field: string) =>
  rawNumber(value) ?? fail(`${field} is not a number: ${value}`)

const flows = (list: z.infer<typeof rankSchema>): BrokerFlow[] =>
  list.flatMap((row) => {
    if (!('name' in row)) return []
    const buy = lots(row.buyVolK, 'buyVolK')
    const sell = lots(row.sellVolK, 'sellVolK')
    // Yahoo's own `volume` is the magnitude (positive for sellers too); keep a signed net.
    return [{ name: row.name, buy, sell, net: buy - sell }]
  })

/** Oldest first. */
export function normalizeBrokerTrades(
  response: z.infer<typeof brokerTradesSchema>,
): StockBrokerDay[] {
  return response.list
    .map((row) => {
      const date = row.date.slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`date ${row.date}`)
      return {
        date,
        topBuyers: flows(row.buyerRankList).toSorted((a, b) => b.net - a.net),
        topSellers: flows(row.sellerRankList).toSorted((a, b) => a.net - b.net),
        net: lots(row.totalDifferenceVolK, 'totalDifferenceVolK'),
      }
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

/** The last `days` trading days (at most 30) of a Taiwan security's top broker branches. */
export async function fetchYahooBrokerTrades(
  id: InstrumentId,
  days: number,
  signal?: AbortSignal,
): Promise<StockBrokerDay[]> {
  const venue = venueOf(id)
  if (venue !== 'tse' && venue !== 'otc') {
    throw new RangeError(`broker data exists only for Taiwan securities, not ${id}`)
  }
  const limit = Math.min(Math.max(1, Math.trunc(days)), BROKER_HISTORY_MAX_DAYS)
  const symbol = encodeURIComponent(toYahooSymbol(id))
  const url = `${YAHOO_RESOURCE}/StockServices.brokerTrades;limit=${limit};sortBy=-date;symbol=${symbol}`
  const response = await requestJson(url, brokerTradesSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeBrokerTrades(response)
}
