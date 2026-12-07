import { z } from 'zod/mini'

import { fromYahooTwSymbol, type InstrumentId } from '../../../domain/instrument'
import type { Quote } from '../../../domain/quote'
import type { Sector } from '../../../domain/sectors'

import { requestJson } from '../../http/request'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter, yahooNumber } from './client'
import { normalizeStockList, stockListResponseSchema } from './stock-list'

export interface SectorQuote {
  symbol: string
  price: number
  prevClose: number
  /** TWD. */
  turnover: number | null
  /** Epoch ms. */
  time: number
}

// docs/research/data-sources.md §8.2 — sector indices quote through stockList like any symbol.
const sectorQuoteSchema = z.array(
  z.object({
    symbol: z.string(),
    price: yahooNumber,
    regularMarketPreviousClose: yahooNumber,
    turnoverM: z.optional(z.nullable(z.union([z.string(), z.number()]))),
    regularMarketTime: z.optional(z.nullable(z.string())),
  }),
)
export { sectorQuoteSchema }

export function normalizeSectorQuotes(
  rows: z.infer<typeof sectorQuoteSchema>,
): Record<string, SectorQuote> {
  const result: Record<string, SectorQuote> = {}
  for (const row of rows) {
    const price = rawNumber(row.price)
    const prevClose = rawNumber(row.regularMarketPreviousClose)
    if (price === null || prevClose === null) continue
    const turnoverM = rawNumber(row.turnoverM ?? null)
    const time = row.regularMarketTime ? Date.parse(row.regularMarketTime) : Number.NaN
    result[row.symbol] = {
      symbol: row.symbol,
      price,
      prevClose,
      turnover: turnoverM === null ? null : turnoverM * 1e6,
      time: Number.isFinite(time) ? time : 0,
    }
  }
  return result
}

/** Quotes of sector indices, keyed by their Yahoo symbol, in one request. */
export async function fetchYahooSectorQuotes(
  sectors: readonly Sector[],
  signal?: AbortSignal,
): Promise<Record<string, SectorQuote>> {
  if (sectors.length === 0) return {}
  const symbols = sectors.map((sector) => encodeURIComponent(sector.symbol)).join(',')
  const rows = await requestJson(
    `${YAHOO_RESOURCE}/StockServices.stockList;symbols=${symbols}`,
    sectorQuoteSchema,
    { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
  )
  return normalizeSectorQuotes(rows)
}

// getClassQuotes: constituents of a sector as stockList rows, 30 per page (verified 2026-12-04;
// a larger `limit` is ignored). Not referenced by Yahoo's own page script; found by naming.
const classQuotesSchema = z.object({
  list: stockListResponseSchema,
  pagination: z.optional(
    z.nullable(z.object({ nextOffset: z.optional(z.nullable(z.union([z.string(), z.number()]))) })),
  ),
})
export { classQuotesSchema }

const MAX_PAGES = 10

export function normalizeClassQuotes(rows: z.infer<typeof stockListResponseSchema>): Quote[] {
  const lookup = new Map<string, InstrumentId>()
  for (const row of rows) {
    const id = fromYahooTwSymbol(row.symbol)
    if (id) lookup.set(row.symbol, id)
  }
  return Object.values(normalizeStockList(rows, lookup))
}

/** All constituents of a sector (up to 300), with full quotes. */
export async function fetchYahooSectorConstituents(
  sector: Sector,
  signal?: AbortSignal,
): Promise<Quote[]> {
  const exchange = sector.market === 'tse' ? 'TAI' : 'TWO'
  const rows: z.infer<typeof stockListResponseSchema> = []
  let offset: number | null = 0
  for (let page = 0; page < MAX_PAGES && offset !== null; page++) {
    const response: z.infer<typeof classQuotesSchema> = await requestJson(
      `${YAHOO_RESOURCE}/StockServices.getClassQuotes;sectorId=${sector.id};exchange=${exchange};offset=${offset}`,
      classQuotesSchema,
      { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
    )
    rows.push(...response.list)
    const next: number = Number(response.pagination?.nextOffset ?? Number.NaN)
    offset = Number.isFinite(next) && next > offset ? next : null
  }
  return normalizeClassQuotes(rows)
}
