import { z } from 'zod/mini'

import { isIndex, venueOf, yahooLookup, type InstrumentId } from '../../../domain/instrument'
import type { MarketBreadth, OrderFlow, QuoteExtras } from '../../../domain/fundamentals'
import type { PriceLevel, Quote } from '../../../domain/quote'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import {
  inBatches,
  rawNumber,
  STOCK_LIST_BATCH,
  YAHOO_RESOURCE,
  YAHOO_SOURCE,
  yahooLimiter,
  yahooNumber,
} from './client'

// Fields: docs/research/data-sources.md §1.3
const orderLevelSchema = z.object({
  bid: z.optional(z.string()),
  ask: z.optional(z.string()),
  bidVol: z.optional(z.nullable(z.number())),
  askVol: z.optional(z.nullable(z.number())),
})

export const stockListRowSchema = z.object({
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

export const stockListResponseSchema = rowsOf(stockListRowSchema, {
  source: YAHOO_SOURCE,
  list: 'stockList',
})

export type StockListResponse = z.infer<typeof stockListResponseSchema>

/** Yahoo counts Taiwan stock volume in shares; our unit for TWSE/TPEx is lots (張). */
const SHARES_PER_LOT = 1000

/**
 * Yahoo's labels for the market-order level in `orderbook` (§1.3): bids at a locked limit-up read
 * 市價 (verified 2026-12-10), asks at a locked limit-down read `-` with a size (verified
 * 2026-12-11, same lots as MIS's 0.0000 level). An empty level is also `-`, with size 0.
 */
const MARKET_ORDER = '市價'
const NO_PRICE = '-'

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
      (row.orderbook ?? []).flatMap((level, i): PriceLevel[] => {
        const label = level[side] ?? null
        const size = (level[side === 'bid' ? 'bidVol' : 'askVol'] ?? 0) / perUnit
        // The market-order queue heads the book at a locked limit, as in MIS (§1.3).
        const market = label === MARKET_ORDER || (label === NO_PRICE && i === 0)
        if (market) return size > 0 ? [{ price: 'market', size }] : []
        const price = rawNumber(label)
        return price !== null && price > 0 ? [{ price, size }] : []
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
 * Quotes for any venue in one request (comma-separated symbols). The primary source for every
 * venue (ADR 0018); US equities are delayed 15 minutes by Yahoo. `time` is the last trade, `0`
 * before today's first trade.
 */
export async function fetchYahooQuotes(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, Quote>> {
  if (ids.length === 0) return {}
  const parts = await inBatches(ids, STOCK_LIST_BATCH, async (batch) => {
    const lookup = yahooLookup(batch)
    const symbols = [...lookup.keys()].map(encodeURIComponent).join(',')
    const url = `${YAHOO_RESOURCE}/StockServices.stockList;fields=avgPrice%2Corderbook;symbols=${symbols}`
    const response = await requestJson(url, stockListResponseSchema, {
      source: YAHOO_SOURCE,
      signal,
      limiter: yahooLimiter,
    })
    return normalizeStockList(response, lookup)
  })
  return Object.assign({}, ...parts)
}

// Intraday statistics in the same response (docs/research/data-sources.md §1.3). Unlike the
// quote fields these are plain strings or numbers, and `"-"` / `null` when not applicable.
const plain = z.optional(z.nullable(z.union([z.string(), z.number()])))
const extrasSchema = rowsOf(
  z.object({
    symbol: z.string(),
    avgPrice: plain,
    inMarket: plain,
    outMarket: plain,
    turnoverM: plain,
    sectorName: z.optional(z.nullable(z.string())),
    openInterest: plain,
    epsTrailingTwelveMonths: plain,
    trailingPE: plain,
    marketCap: plain,
    fiftyTwoWeekHigh: plain,
    fiftyTwoWeekLow: plain,
    previousVolume: plain,
    // Headline indices and futures (§8.1); values are `{ raw, fmt }` or plain strings.
    indexMeta: z.optional(
      z.nullable(
        z.object({
          upCount: yahooNumber,
          limitUpCount: yahooNumber,
          downCount: yahooNumber,
          limitDownCount: yahooNumber,
          unchangeCount: yahooNumber,
          noDealCount: yahooNumber,
          onlyBidLimitCount: yahooNumber,
          onlyAskLimitCount: yahooNumber,
          bidCount: yahooNumber,
          askCount: yahooNumber,
          bidVolumeK: yahooNumber,
          askVolumeK: yahooNumber,
          dealCount: yahooNumber,
          dealVolumeK: yahooNumber,
        }),
      ),
    ),
  }),
  { source: YAHOO_SOURCE, list: 'stockList/extras' },
)
export { extrasSchema as stockListExtrasSchema }

const SUFFIX: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }

/** `"3.636T"` → 3.636e12. */
function scaled(value: string | number | null | undefined): number | null {
  if (typeof value !== 'string') return rawNumber(value ?? null)
  const match = /^([\d.]+)([KMBT])?$/.exec(value.trim())
  return match ? Number(match[1]) * (SUFFIX[match[2] ?? ''] ?? 1) : null
}

function breadthOf(meta: z.infer<typeof extrasSchema>[number]['indexMeta']): MarketBreadth | null {
  if (!meta) return null
  const up = rawNumber(meta.upCount)
  const down = rawNumber(meta.downCount)
  if (up === null || down === null) return null
  const breadth = {
    up,
    limitUp: rawNumber(meta.limitUpCount) ?? 0,
    down,
    limitDown: rawNumber(meta.limitDownCount) ?? 0,
    unchanged: rawNumber(meta.unchangeCount) ?? 0,
    noTrade: rawNumber(meta.noDealCount) ?? 0,
    lockedLimitUp: rawNumber(meta.onlyBidLimitCount),
    lockedLimitDown: rawNumber(meta.onlyAskLimitCount),
  }
  // Futures carry an indexMeta of zeros (verified 2026-12-04 on WTX&): no breadth to show.
  return breadth.up + breadth.down + breadth.unchanged + breadth.noTrade > 0 ? breadth : null
}

/**
 * Order statistics from `indexMeta`. Its `…VolumeK` fields are thousands of the raw volume unit:
 * an index's raw volume is shares, so thousands are lots; a future's is contracts. Verified
 * 2026-12-08: `^TWII` `dealVolumeK` equals its `volumeK`; `WTX&` `dealVolumeK` 2.778 = 2,778
 * contracts in the night session.
 */
function orderFlowOf(
  meta: z.infer<typeof extrasSchema>[number]['indexMeta'],
  venue: string,
): OrderFlow | null {
  if (!meta) return null
  const bidOrders = rawNumber(meta.bidCount)
  const askOrders = rawNumber(meta.askCount)
  const bidK = rawNumber(meta.bidVolumeK)
  const askK = rawNumber(meta.askVolumeK)
  if (bidOrders === null || askOrders === null || bidK === null || askK === null) return null
  const perK = venue === 'fut' ? 1000 : 1
  const dealK = rawNumber(meta.dealVolumeK)
  return {
    bidOrders,
    askOrders,
    bidVolume: Math.round(bidK * perK),
    askVolume: Math.round(askK * perK),
    trades: rawNumber(meta.dealCount),
    tradedVolume: dealK === null ? null : Math.round(dealK * perK),
  }
}

/** `previousVolume` is in the raw unit (shares for stocks); indices carry none. */
function prevVolumeOf(
  row: z.infer<typeof extrasSchema>[number],
  id: InstrumentId,
  perUnit: number,
): number | null {
  if (isIndex(id)) return null
  const raw = rawNumber(row.previousVolume ?? null)
  return raw === null ? null : raw / perUnit
}

export function normalizeQuoteExtras(
  response: z.infer<typeof extrasSchema>,
  lookup: ReadonlyMap<string, InstrumentId>,
): Partial<Record<InstrumentId, QuoteExtras>> {
  const result: Partial<Record<InstrumentId, QuoteExtras>> = {}
  for (const row of response) {
    const id = lookup.get(row.symbol)
    if (!id) continue
    const venue = venueOf(id)
    // In / out volumes come in thousands of the raw volume unit (shares for stocks, contracts
    // for futures): lots (張) for Taiwan stocks, contracts (口) × 1000 for futures. Verified
    // 2026-12-04: inside + outside ≈ volumeK.
    const perUnit = venue === 'tse' || venue === 'otc' ? SHARES_PER_LOT : 1
    const volume = (n: number | null) => (n === null ? null : (n * 1000) / perUnit)
    const turnoverM = rawNumber(row.turnoverM ?? null)
    result[id] = {
      avgPrice: rawNumber(row.avgPrice ?? null),
      inside: volume(rawNumber(row.inMarket ?? null)),
      outside: volume(rawNumber(row.outMarket ?? null)),
      turnover: turnoverM ? turnoverM * 1e6 : null,
      sector: row.sectorName || null,
      openInterest: rawNumber(row.openInterest ?? null),
      eps: rawNumber(row.epsTrailingTwelveMonths ?? null),
      pe: rawNumber(row.trailingPE ?? null),
      marketCap: scaled(row.marketCap),
      high52: rawNumber(row.fiftyTwoWeekHigh ?? null),
      low52: rawNumber(row.fiftyTwoWeekLow ?? null),
      prevVolume:
        venue === 'tse' || venue === 'otc' || venue === 'fut'
          ? prevVolumeOf(row, id, perUnit)
          : null,
      breadth: breadthOf(row.indexMeta),
      orderFlow: orderFlowOf(row.indexMeta, venue),
    }
  }
  return result
}

/**
 * Intraday statistics (average price, inside/outside volume, turnover…) for any venue, in
 * batches of {@link STOCK_LIST_BATCH} symbols.
 */
export async function fetchYahooQuoteExtras(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Partial<Record<InstrumentId, QuoteExtras>>> {
  if (ids.length === 0) return {}
  const parts = await inBatches(ids, STOCK_LIST_BATCH, async (batch) => {
    const lookup = yahooLookup(batch)
    const symbols = [...lookup.keys()].map(encodeURIComponent).join(',')
    const url = `${YAHOO_RESOURCE}/StockServices.stockList;fields=avgPrice;symbols=${symbols}`
    const response = await requestJson(url, extrasSchema, {
      source: YAHOO_SOURCE,
      signal,
      limiter: yahooLimiter,
    })
    return normalizeQuoteExtras(response, lookup)
  })
  return Object.assign({}, ...parts)
}
