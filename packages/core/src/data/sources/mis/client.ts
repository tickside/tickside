import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const MIS_SOURCE = 'mis'
export const MIS_API = 'https://mis.twse.com.tw/stock/api'

/**
 * One budget for every MIS request from every extension page. The real blocking threshold is
 * unknown; 4 per 5 s is a conservative guess that has held so far (docs/research/data-sources.md §1.1).
 */
export const misLimiter = createRateLimiter({
  limit: 4,
  windowMs: 5_000,
  store: sharedLimiterStore('tickside:limiter:mis'),
})
