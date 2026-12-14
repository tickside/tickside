import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const CMONEY_SOURCE = 'cmoney'
export const CMONEY_ORIGIN = 'https://www.cmoney.tw'

/**
 * www.cmoney.tw, the 股市爆料同學會 forum's public pages (data-sources §18): one ~1 MB page a day
 * carries every group, so a small budget is plenty. Owner's ruling 2026-12-11: personal use only.
 */
export const cmoneyLimiter = createRateLimiter({
  limit: 2,
  windowMs: 10_000,
  store: sharedLimiterStore('tickside:limiter:cmoney'),
})
