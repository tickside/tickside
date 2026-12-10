import { z } from 'zod/mini'

import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const YAHOO_SOURCE = 'yahoo'
export const YAHOO_RESOURCE = 'https://tw.stock.yahoo.com/_td-stock/api/resource'

/**
 * One budget for every Yahoo request from every extension page. No known threshold; requests are
 * batched (one per poll per resource), so this mostly guards against bugs and dev reload loops.
 * 12 since Taiwan quotes moved here from MIS (ADR 0018): MIS's 4 plus Yahoo's former 8, so the
 * same traffic goes out no faster than before. The home page alone polls up to four quote
 * groups (pinned and watchlist, Taiwan and other) per page every 5 s.
 */
export const yahooLimiter = createRateLimiter({
  limit: 12,
  windowMs: 5_000,
  store: sharedLimiterStore('tickside:limiter:yahoo'),
})

/** Yahoo wraps numbers as `{ raw, fmt }`; `raw` may be a number, a numeric string or `"-"`. */
export const yahooNumber = z.optional(
  z.nullable(z.object({ raw: z.optional(z.nullable(z.union([z.number(), z.string()]))) })),
)

export function rawNumber(value: z.infer<typeof yahooNumber> | string | number): number | null {
  const raw = typeof value === 'object' && value !== null ? value.raw : value
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

/**
 * `stockList` takes at most about 70 symbols: 70 works, 75 returns HTTP 400 (verified
 * 2026-12-08, data-sources §1.3). Callers split larger lists into batches; the fixed sector
 * table (53 symbols) fits in one.
 */
export const STOCK_LIST_BATCH = 50

/** Runs `fetch` once per batch of at most `size` items and merges the records. */
export async function inBatches<T, R>(
  items: readonly T[],
  size: number,
  fetch: (batch: readonly T[]) => Promise<R>,
): Promise<R[]> {
  const batches: T[][] = []
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size))
  return Promise.all(batches.map(fetch))
}
