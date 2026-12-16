import { z } from 'zod/mini'

import { fromYahooTwSymbol, toYahooSymbol, type InstrumentId } from '../../../domain/instrument'
import type { Quote } from '../../../domain/quote'
import type { Sector } from '../../../domain/sectors'
import {
  STOCK_GROUP_LABELS,
  type StockGroup,
  type StockGroupKind,
} from '../../../domain/stock-groups'

import { SourceError } from '../../http/errors'
import { parseJson, requestJson, requestText } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter, yahooNumber } from './client'
import { normalizeStockList, stockListRowSchema } from './stock-list'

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
const sectorQuoteSchema = rowsOf(
  z.object({
    symbol: z.string(),
    price: yahooNumber,
    regularMarketPreviousClose: yahooNumber,
    turnoverM: z.optional(z.nullable(z.union([z.string(), z.number()]))),
    regularMarketTime: z.optional(z.nullable(z.string())),
  }),
  { source: YAHOO_SOURCE, list: 'stockList/sectors' },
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
const classRowSchema = z.extend(stockListRowSchema, {
  exchange: z.optional(z.nullable(z.string())),
})
const classQuotesSchema = z.object({
  list: z.array(classRowSchema),
  pagination: z.optional(
    z.nullable(z.object({ nextOffset: z.optional(z.nullable(z.union([z.string(), z.number()]))) })),
  ),
})
export { classQuotesSchema }

const MAX_PAGES = 10

/** Yahoo's exchange for the emerging stock market (興櫃); its symbols end in `.TWO` too. */
const EMERGING = 'OES'

/**
 * Listed and OTC members as quotes. Emerging-market (興櫃) members are dropped: their `.TWO`
 * symbols would read as OTC ids, and they have no price limits and trade in odd share counts
 * (data-sources §8.2.2). Groups have a few (AI人工智慧 5 of 62); sectors none.
 */
export function normalizeClassQuotes(rows: z.infer<typeof classQuotesSchema>['list']): Quote[] {
  const listed = rows.filter((row) => row.exchange !== EMERGING)
  const lookup = new Map<string, InstrumentId>()
  for (const row of listed) {
    const id = fromYahooTwSymbol(row.symbol)
    if (id) lookup.set(row.symbol, id)
  }
  return Object.values(normalizeStockList(listed, lookup))
}

/** Every page of a `getClassQuotes` query (up to 300 securities), with full quotes. */
async function fetchClassQuotes(query: string, signal?: AbortSignal): Promise<Quote[]> {
  const rows: z.infer<typeof classQuotesSchema>['list'] = []
  let offset: number | null = 0
  for (let page = 0; page < MAX_PAGES && offset !== null; page++) {
    const response: z.infer<typeof classQuotesSchema> = await requestJson(
      `${YAHOO_RESOURCE}/StockServices.getClassQuotes;${query};offset=${offset}`,
      classQuotesSchema,
      { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
    )
    rows.push(...response.list)
    const next: number = Number(response.pagination?.nextOffset ?? Number.NaN)
    offset = Number.isFinite(next) && next > offset ? next : null
  }
  return normalizeClassQuotes(rows)
}

/** All constituents of a sector (up to 300), with full quotes. */
export async function fetchYahooSectorConstituents(
  sector: Sector,
  signal?: AbortSignal,
): Promise<Quote[]> {
  const exchange = sector.market === 'tse' ? 'TAI' : 'TWO'
  return fetchClassQuotes(`sectorId=${sector.id};exchange=${exchange}`, signal)
}

/**
 * All listed and OTC constituents of a concept, business group or electronics industry
 * (data-sources §8.2.2), with full quotes; emerging-market (興櫃) members are left out. The label is required: a name alone answers the
 * union of every kind with that name (台積電: 65 concept and 5 group stocks). An unknown name
 * answers nothing.
 */
export async function fetchYahooGroupConstituents(
  group: StockGroup,
  signal?: AbortSignal,
): Promise<Quote[]> {
  const label = encodeURIComponent(STOCK_GROUP_LABELS[group.kind])
  const name = encodeURIComponent(group.name)
  return fetchClassQuotes(`categoryLabel=${label};categoryName=${name}`, signal)
}

// categoryRanks: Yahoo's five concepts with today's best change. Only concepts answer (the other
// labels 400) and only five (a `limit` 400s too). The change is the equal-weighted mean of the
// members that traded (verified 2026-12-11 against all five, data-sources §8.2.2). With a
// `symbol` it ranks only the concepts that stock is in, still five at most.
export const conceptRanksSchema = z.object({
  stockList: rowsOf(
    z.object({
      categoryName: z.string(),
      categoryRankDay: z.optional(z.nullable(z.string())),
      categoryRankMonth: z.optional(z.nullable(z.string())),
    }),
    { source: YAHOO_SOURCE, list: 'categoryRanks' },
  ),
})

export interface GroupChange {
  group: StockGroup
  /** Ratio (`-0.0106` for -1.06%). */
  changeRatio: number | null
  /**
   * Yahoo's `categoryRankMonth` as a ratio: the members' equal-weighted change from the close 20
   * trading days ago (verified 2026-12-14, data-sources §8.2.2). Only with a `symbol`.
   */
  monthChangeRatio: number | null
}

const percentRatio = (text: string | null | undefined): number | null => {
  const value = Number.parseFloat(text ?? '')
  return Number.isFinite(value) ? Number((value / 100).toFixed(6)) : null
}

export function normalizeConceptRanks(response: z.infer<typeof conceptRanksSchema>): GroupChange[] {
  return response.stockList.map((row) => ({
    group: { kind: 'concept', name: row.categoryName },
    changeRatio: percentRatio(row.categoryRankDay),
    monthChangeRatio: percentRatio(row.categoryRankMonth),
  }))
}

/** The most `categoryRanks` returns: a stock in more concepts gets its five best today. */
export const CONCEPT_RANKS_LIMIT = 5

/** Yahoo's five concepts with the best change today, best first. */
export async function fetchYahooTopConcepts(signal?: AbortSignal): Promise<GroupChange[]> {
  const label = encodeURIComponent(STOCK_GROUP_LABELS.concept)
  const response = await requestJson(
    `${YAHOO_RESOURCE}/StockServices.categoryRanks;label=${label}`,
    conceptRanksSchema,
    { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
  )
  return normalizeConceptRanks(response)
}

export interface ConceptsOf {
  /** Best change today first. */
  concepts: GroupChange[]
  /** False when Yahoo returned its limit: the stock may be in more concepts than these. */
  complete: boolean
}

/**
 * The concepts a listed or OTC stock is in (data-sources §8.2.2): one request, but at most the
 * five with the best change today, so a stock in more (2330 is in AI人工智慧 and 5G too) is
 * marked incomplete. ETFs and stocks in no concept get none.
 */
export async function fetchYahooConceptsOf(
  id: InstrumentId,
  signal?: AbortSignal,
): Promise<ConceptsOf> {
  const label = encodeURIComponent(STOCK_GROUP_LABELS.concept)
  const symbol = encodeURIComponent(toYahooSymbol(id))
  const response = await requestJson(
    `${YAHOO_RESOURCE}/StockServices.categoryRanks;label=${label};symbol=${symbol}`,
    conceptRanksSchema,
    { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
  )
  const concepts = normalizeConceptRanks(response)
  return { concepts, complete: concepts.length < CONCEPT_RANKS_LIMIT }
}

// The sector page's StockClassesStore, read only by the contract test to compare with the
// constant lists (SECTORS, STOCK_GROUP_NAMES); the extension and the MCP never fetch it.
const STORE_KEYS: Record<StockGroupKind, string> = {
  concept: 'CONCEPT_STOCK',
  conglomerate: 'CONSORTIUM_STOCK',
  electronics: 'ELECTRONICS_INDUSTRY',
}
const classStoreSchema = z.object(
  Object.fromEntries(
    Object.values(STORE_KEYS).map((key) => [
      key,
      z.object({
        list: rowsOf(z.object({ name: z.string() }), {
          source: YAHOO_SOURCE,
          list: `StockClassesStore/${key}`,
        }),
      }),
    ]),
  ),
)

/** The group names of each kind on the page, in its order. */
export function parseStockClassesStore(html: string): Record<StockGroupKind, string[]> {
  const at = html.indexOf('"StockClassesStore"')
  const start = at < 0 ? -1 : html.indexOf('{', at)
  if (start < 0) throw new SourceError('parse', YAHOO_SOURCE, 'class page: no StockClassesStore')
  let depth = 0
  let inString = false
  let end = -1
  for (let i = start; i < html.length && end < 0; i++) {
    const c = html[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) end = i
  }
  if (end < 0) throw new SourceError('parse', YAHOO_SOURCE, 'class page: unterminated store')
  const store = parseJson(html.slice(start, end + 1), classStoreSchema, { source: YAHOO_SOURCE })
  const names = (kind: StockGroupKind) => store[STORE_KEYS[kind]]!.list.map((g) => g.name)
  return {
    concept: names('concept'),
    conglomerate: names('conglomerate'),
    electronics: names('electronics'),
  }
}

export async function fetchYahooClassPageGroups(
  signal?: AbortSignal,
): Promise<Record<StockGroupKind, string[]>> {
  const html = await requestText('https://tw.stock.yahoo.com/class', {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return parseStockClassesStore(html)
}
