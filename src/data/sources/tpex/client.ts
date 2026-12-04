import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const TPEX_SOURCE = 'tpex'
export const TPEX_OPENAPI = 'https://www.tpex.org.tw/openapi/v1'

/** Bulk end-of-day datasets fetched at most a few times a day; the limit only guards bugs. */
export const tpexLimiter = createRateLimiter({
  limit: 4,
  windowMs: 10_000,
  store: sharedLimiterStore('tickside:limiter:tpex'),
})
