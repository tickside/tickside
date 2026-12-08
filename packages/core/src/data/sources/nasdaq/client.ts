import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const NASDAQ_SOURCE = 'nasdaq'
export const NASDAQ_API = 'https://api.nasdaq.com/api'

/**
 * api.nasdaq.com, an unofficial website API (us-extended-hours-frontier §2.2): polled only for
 * US prices outside regular hours, 20 symbols a request. No rate-limit headers were seen.
 */
export const nasdaqLimiter = createRateLimiter({
  limit: 4,
  windowMs: 5_000,
  store: sharedLimiterStore('tickside:limiter:nasdaq'),
})
