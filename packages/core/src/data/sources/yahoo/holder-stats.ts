import { z } from 'zod/mini'

import type { HolderWeek } from '../../../domain/chips'
import { toYahooSymbol, type InstrumentId } from '../../../domain/instrument'
import { requestJson } from '../../http/request'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §7.3. Unofficial: found in Yahoo's front-end code.

/** The first week with major-holder figures; the foreign ratio starts a month earlier. */
export const HOLDER_STATS_FROM = '2019-11-01'

const percent = z.nullable(z.string())

export const holderStatsSchema = z.object({
  list: z.array(
    z.object({
      endDate: z.string(),
      mainHolderCount: percent,
      mainHoldPercent: percent,
      foreignHoldPercent: percent,
      dirSupHoldPercent: percent,
    }),
  ),
})

const toNumber = (text: string | null) => {
  if (text === null || text === '') return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}
const toRatio = (text: string | null) => {
  const n = toNumber(text)
  return n === null ? null : Number((n / 100).toFixed(6))
}

/** Newest first, as requested. */
export function normalizeHolderStats(response: z.infer<typeof holderStatsSchema>): HolderWeek[] {
  return response.list.map((row) => ({
    date: row.endDate.slice(0, 10),
    majorHolders: toNumber(row.mainHolderCount),
    majorRatio: toRatio(row.mainHoldPercent),
    foreignRatio: toRatio(row.foreignHoldPercent),
    directorRatio: toRatio(row.dirSupHoldPercent),
  }))
}

/**
 * The weeks starting between `from` and `to` (`YYYY-MM-DD`, Taipei), newest first, in one
 * request: Yahoo filters by a week's start, so the newest week may end a few days after `to`
 * (data-sources §7.3). Yahoo answers at most about 120 weeks per request, so keep a span within
 * two years.
 */
export async function fetchYahooHolderStats(
  id: InstrumentId,
  { from, to }: { from: string; to: string },
  signal?: AbortSignal,
): Promise<HolderWeek[]> {
  const date = encodeURIComponent(`${from}T00:00:00+08:00-${to}T23:59:59+08:00`)
  const symbol = encodeURIComponent(toYahooSymbol(id))
  const url = `${YAHOO_RESOURCE}/StockServices.holderStats;date=${date};limit=100;sortBy=-date;symbol=${symbol}`
  const response = await requestJson(url, holderStatsSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeHolderStats(response)
}
