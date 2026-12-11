import { z } from 'zod/mini'

import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §17: Yahoo's stock screener. Signed out it lists only two
// matches, but `screenerResultQuotesTotal` counts them all: one request is one market-wide count.

/** A screener condition as Yahoo's criteria list names it (`StockServices.screenerCriteria`). */
export interface ScreenerCriterion {
  id: string
  values: string[]
}

export const screenerResultSchema = z.object({
  screenerResultDataTime: z.optional(z.nullable(z.string())),
  screenerResultQuotesTotal: z.number(),
})

export interface ScreenerCount {
  count: number
  /** Epoch ms of Yahoo's result time (`2026/12/11 12:36`, Taipei); `null` when absent. */
  time: number | null
}

export function normalizeScreenerCount(
  response: z.infer<typeof screenerResultSchema>,
): ScreenerCount {
  const match = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(
    response.screenerResultDataTime ?? '',
  )
  const time = match
    ? Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00+08:00`)
    : null
  if (
    !Number.isInteger(response.screenerResultQuotesTotal) ||
    response.screenerResultQuotesTotal < 0
  ) {
    throw new SourceError(
      'schema',
      YAHOO_SOURCE,
      `screener total ${response.screenerResultQuotesTotal}`,
    )
  }
  return { count: response.screenerResultQuotesTotal, time }
}

/** How many listed and OTC stocks meet all `criteria` (one request). */
export async function fetchYahooScreenerCount(
  criteria: readonly ScreenerCriterion[],
  signal?: AbortSignal,
): Promise<ScreenerCount> {
  // The page sends the criteria JSON-encoded twice.
  const encoded = encodeURIComponent(JSON.stringify(JSON.stringify({ criteria })))
  const response = await requestJson(
    `${YAHOO_RESOURCE}/StockServices.fetchScreenerResult;criteria=${encoded};offset=0;limit=50`,
    screenerResultSchema,
    { source: YAHOO_SOURCE, signal, limiter: yahooLimiter },
  )
  return normalizeScreenerCount(response)
}
