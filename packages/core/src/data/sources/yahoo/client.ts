import { z } from 'zod/mini'

import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const YAHOO_SOURCE = 'yahoo'
export const YAHOO_RESOURCE = 'https://tw.stock.yahoo.com/_td-stock/api/resource'

/**
 * One budget for every Yahoo request from every extension page. No known threshold; requests are
 * batched (one per poll per resource), so this mostly guards against bugs and dev reload loops.
 *
 * - The home page alone polls up to four quote groups (pinned and watchlist, Taiwan and other) per
 *   page every 5 s, and opening a stock's 籌碼 asks for eight at once: 18 lets both through.
 * - What nobody waits for (`background`: a sector's peers, a whole group's chips) has 4 of its own:
 *   enough to get on beside the polls of two pages, and room left for a click.
 * - Eight at a time, so that those of one stock come in together: one after another took 3 s.
 */
export const yahooLimiter = createRateLimiter({
  limit: 18,
  backgroundLimit: 4,
  windowMs: 5_000,
  concurrency: 8,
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
