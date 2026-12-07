import { z } from 'zod/mini'

import { fromYahooTwSymbol } from '../../../domain/instrument'
import type { RankEntry, Ranking, RankingKind } from '../../../domain/ranking'

import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §9.1. Values are plain strings (`"+10%"`, `"75.9"`) or null.
const cell = z.optional(z.nullable(z.union([z.string(), z.number()])))
const rankSchema = z.object({
  list: z.array(
    z.object({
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
    }),
  ),
  rankTime: z.optional(z.nullable(z.string())),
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

export function normalizeRank(response: z.infer<typeof rankSchema>): Ranking {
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
      },
    ]
  })
  const asOf = response.rankTime ? Date.parse(response.rankTime) : Number.NaN
  return { entries, asOf: Number.isFinite(asOf) ? asOf : 0 }
}

/** Top 30 of one ranking for listed (`tse`) or OTC (`otc`) stocks. */
export async function fetchYahooRanking(
  kind: RankingKind,
  market: 'tse' | 'otc',
  signal?: AbortSignal,
): Promise<Ranking> {
  const exchange = market === 'tse' ? 'TAI' : 'TWO'
  const url = `${YAHOO_RESOURCE}/StockServices.rank;exchange=${exchange};limit=30;offset=0;period=1D;sortBy=${SORT_BY[kind]}`
  const response = await requestJson(url, rankSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  if (response.list.length === 0)
    throw new SourceError('upstream', YAHOO_SOURCE, 'empty ranking', { url })
  return normalizeRank(response)
}
