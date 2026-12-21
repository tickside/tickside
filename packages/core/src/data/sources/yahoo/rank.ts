import { z } from 'zod/mini'

import { fromYahooTwSymbol } from '../../../domain/instrument'
import type { RankEntry, Ranking, RankingKind, RankingMarket } from '../../../domain/ranking'

import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §9.1. Values are plain strings (`"+10%"`, `"75.9"`) or null.
const cell = z.optional(z.nullable(z.union([z.string(), z.number()])))
const rankSchema = z.object({
  list: rowsOf(
    z.object({
      rank: cell,
      symbol: z.string(),
      name: z.optional(z.nullable(z.string())),
      symbolName: z.optional(z.nullable(z.string())),
      price: cell,
      change: cell,
      changePercent: cell,
      previousClose: cell,
      previousChange: cell,
      previousChangePercent: cell,
      volume: cell,
      turnoverK: cell,
      dayHighLowDiff: cell,
      overboughtK: cell,
      limitUp: z.optional(z.nullable(z.boolean())),
      limitDown: z.optional(z.nullable(z.boolean())),
      dayHighLimitUp: z.optional(z.nullable(z.boolean())),
      dayLowLimitDown: z.optional(z.nullable(z.boolean())),
    }),
    { source: YAHOO_SOURCE, list: 'rank' },
  ),
  rankTime: z.optional(z.nullable(z.string())),
  pagination: z.optional(
    z.nullable(
      z.object({
        resultsTotal: z.optional(z.nullable(z.union([z.number(), z.string()]))),
        nextOffset: z.optional(z.nullable(z.union([z.number(), z.string()]))),
      }),
    ),
  ),
})
export { rankSchema as yahooRankSchema }

const SORT_BY: Record<RankingKind, string> = {
  gainers: '-changePercent',
  losers: 'changePercent',
  volume: '-volume',
  turnover: '-turnoverK',
  amplitude: '-dayHighLowDiff',
  foreign: '-foreignOverbought',
  trust: '-investmentTrustOverbought',
  dealer: '-dealerOverbought',
}

/** `"+10%"` → 0.1 */
const percent = (value: string | number | null | undefined) => {
  const n = rawNumber(typeof value === 'string' ? value.replace('%', '') : (value ?? null))
  return n === null ? null : n / 100
}

const wholeNumber = (value: string | number | null | undefined) => {
  const n = Number(value ?? Number.NaN)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/**
 * One page of a ranking; `offset` is where the page starts in the whole list. Yahoo still names
 * a next offset on the last page of a full list (`100` of 100), so the total decides the end.
 */
export function normalizeRank(response: z.infer<typeof rankSchema>, offset = 0): Ranking {
  const entries = response.list.flatMap((row): RankEntry[] => {
    const id = fromYahooTwSymbol(row.symbol)
    if (!id) return []
    // Institutional rankings describe the previous session: today's fields are null and the
    // `previous*` fields hold that session's close and move.
    const live = rawNumber(row.price ?? null) !== null
    const price = rawNumber((live ? row.price : row.previousClose) ?? null)
    const change = rawNumber((live ? row.change : row.previousChange) ?? null)
    const prevClose = price !== null && change !== null ? price - change : null
    const range = rawNumber(row.dayHighLowDiff ?? null)
    const volume = rawNumber(row.volume ?? null)
    const turnoverK = rawNumber(row.turnoverK ?? null)
    return [
      {
        rank: wholeNumber(row.rank),
        id,
        name: row.symbolName ?? row.name ?? row.symbol,
        price,
        change,
        changeRatio: percent(live ? row.changePercent : row.previousChangePercent),
        volume: volume === null ? null : volume / 1000,
        turnover: turnoverK === null ? null : turnoverK * 1000,
        amplitude: range !== null && prevClose ? range / prevClose : null,
        netBuy: rawNumber(row.overboughtK ?? null),
        limitUp: row.limitUp === true,
        limitDown: row.limitDown === true,
        // Touched the limit today but no longer at it (漲停打開 / 跌停打開). Live rankings only:
        // institutional ones describe a previous session without these flags.
        limitUpOpened: live && row.dayHighLimitUp === true && row.limitUp !== true,
        limitDownOpened: live && row.dayLowLimitDown === true && row.limitDown !== true,
      },
    ]
  })
  const asOf = response.rankTime ? Date.parse(response.rankTime) : Number.NaN
  const total = wholeNumber(response.pagination?.resultsTotal)
  const next = wholeNumber(response.pagination?.nextOffset)
  const ended =
    next === null ||
    next <= offset ||
    response.list.length === 0 ||
    (total !== null && next >= total)
  return {
    entries,
    asOf: Number.isFinite(asOf) ? asOf : 0,
    offset,
    nextOffset: ended ? null : next,
    total,
  }
}

const EXCHANGE: Record<RankingMarket, string> = { tse: 'TAI', otc: 'TWO', all: 'ALL' }

/** Yahoo refuses a larger `limit` [verified 2026-12-21: 100 answers, 101 is a 400]. */
export const RANKING_PAGE_MAX = 100

export interface RankingWindow {
  /** Places to skip; 0 starts at first place. */
  offset?: number
  /** Places wanted; fewer come back when the list ends first. */
  count?: number
}

/**
 * `count` places from `offset` of one ranking for listed (`tse`), OTC (`otc`) or both together
 * (`all`, verified 2026-12-08: one list mixing `.TW` and `.TWO`). How far the list goes is
 * Yahoo's to say (`Ranking.total`), not ours: past {@link RANKING_PAGE_MAX} places this asks
 * again from where the last page ended.
 *
 * Each request is a snapshot of its own [verified 2026-12-21 in session: three pages a second
 * apart came from 11:51:58, 11:51:58 and 11:50:18, totals 255, 255 and 250]: a stock can come
 * back on two pages, and is listed once. `asOf` is then the oldest page's time and `total` the
 * first page's.
 */
export async function fetchYahooRanking(
  kind: RankingKind,
  market: RankingMarket,
  { offset = 0, count = 30 }: RankingWindow = {},
  signal?: AbortSignal,
): Promise<Ranking> {
  const exchange = EXCHANGE[market]
  const start = Math.max(0, Math.trunc(offset))
  const wanted = Math.max(1, Math.trunc(count))
  const result: Ranking = { entries: [], asOf: 0, offset: start, nextOffset: start, total: null }
  const seen = new Set<string>()
  while (result.entries.length < wanted && result.nextOffset !== null) {
    const at: number = result.nextOffset
    const limit = Math.min(RANKING_PAGE_MAX, wanted - result.entries.length)
    const url = `${YAHOO_RESOURCE}/StockServices.rank;exchange=${exchange};limit=${limit};offset=${at};period=1D;sortBy=${SORT_BY[kind]}`
    const response = await requestJson(url, rankSchema, {
      source: YAHOO_SOURCE,
      signal,
      limiter: yahooLimiter,
    })
    // Past the end is an empty page; an empty first page means the source is broken.
    if (at === 0 && response.list.length === 0)
      throw new SourceError('upstream', YAHOO_SOURCE, 'empty ranking', { url })
    const page = normalizeRank(response, at)
    if (at === start) result.total = page.total
    if (page.asOf > 0 && (result.asOf === 0 || page.asOf < result.asOf)) result.asOf = page.asOf
    for (const entry of page.entries) {
      if (seen.has(entry.id)) continue
      seen.add(entry.id)
      result.entries.push(entry)
    }
    result.nextOffset = page.nextOffset
  }
  return result
}
