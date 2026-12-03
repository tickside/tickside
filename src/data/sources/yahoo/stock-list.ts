import { z } from 'zod/mini'

import { venueOf, yahooLookup, type InstrumentId } from '@/domain/instrument'
import type { PriceLevel, Quote } from '@/domain/quote'

import { requestJson } from '../../http/request'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter, yahooNumber } from './client'

// Fields: docs/research/data-sources.md §1.3
const orderLevelSchema = z.object({
  bid: z.optional(z.string()),
  ask: z.optional(z.string()),
  bidVol: z.optional(z.nullable(z.number())),
  askVol: z.optional(z.nullable(z.number())),
})

const stockSchema = z.object({
  symbol: z.string(),
  symbolName: z.optional(z.nullable(z.string())),
  price: yahooNumber,
  regularMarketPreviousClose: yahooNumber,
  regularMarketOpen: yahooNumber,
  regularMarketDayHigh: yahooNumber,
  regularMarketDayLow: yahooNumber,
  limitUpPrice: yahooNumber,
  limitDownPrice: yahooNumber,
  volume: z.optional(z.nullable(z.union([z.string(), z.number()]))),
  regularMarketTime: z.optional(z.nullable(z.string())),
  orderbook: z.optional(z.nullable(z.array(orderLevelSchema))),
})

export const stockListResponseSchema = z.array(stockSchema)

export type StockListResponse = z.infer<typeof stockListResponseSchema>

/** Yahoo counts Taiwan stock volume in shares; our unit for TWSE/TPEx is lots (張). */
const SHARES_PER_LOT = 1000

export function normalizeStockList(
  response: StockListResponse,
  lookup: ReadonlyMap<string, InstrumentId>,
): Record<InstrumentId, Quote> {
  const quotes: Record<InstrumentId, Quote> = {}
  for (const row of response) {
    const id = lookup.get(row.symbol)
    const prevClose = rawNumber(row.regularMarketPreviousClose)
    if (!id || prevClose === null) continue
    const venue = venueOf(id)
    const perUnit = venue === 'tse' || venue === 'otc' ? SHARES_PER_LOT : 1
    const toUnit = (n: number | null) => (n === null ? null : n / perUnit)
    const levels = (side: 'bid' | 'ask'): PriceLevel[] =>
      (row.orderbook ?? []).flatMap((level) => {
        const price = rawNumber(level[side] ?? null)
        const size = level[side === 'bid' ? 'bidVol' : 'askVol'] ?? 0
        return price !== null && price > 0 ? [{ price, size: size / perUnit }] : []
      })
    const time = row.regularMarketTime ? Date.parse(row.regularMarketTime) : Number.NaN
    quotes[id] = {
      id,
      name: row.symbolName ?? row.symbol,
      price: rawNumber(row.price),
      prevClose,
      open: rawNumber(row.regularMarketOpen),
      high: rawNumber(row.regularMarketDayHigh),
      low: rawNumber(row.regularMarketDayLow),
      volume: toUnit(rawNumber(row.volume ?? null)),
      limitUp: rawNumber(row.limitUpPrice),
      limitDown: rawNumber(row.limitDownPrice),
      bids: levels('bid'),
      asks: levels('ask'),
      time: Number.isFinite(time) ? time : 0,
    }
  }
  return quotes
}

/**
 * Quotes for any venue in one request (comma-separated symbols). Primary source for futures and
 * US stocks; US equities are delayed 15 minutes by Yahoo.
 */
export async function fetchYahooQuotes(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, Quote>> {
  if (ids.length === 0) return {}
  const lookup = yahooLookup(ids)
  const symbols = [...lookup.keys()].map(encodeURIComponent).join(',')
  const url = `${YAHOO_RESOURCE}/StockServices.stockList;fields=avgPrice%2Corderbook;symbols=${symbols}`
  const response = await requestJson(url, stockListResponseSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeStockList(response, lookup)
}
