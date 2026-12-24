import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const TWSE_SOURCE = 'twse'
export const TWSE_OPENAPI = 'https://openapi.twse.com.tw/v1'

/** Bulk end-of-day datasets fetched at most a few times a day; the limit only guards bugs. */
export const twseLimiter = createRateLimiter({
  limit: 4,
  windowMs: 10_000,
  store: sharedLimiterStore('tickside:limiter:twse'),
})

/** openapi.twse.com.tw is a host of its own, so its files do not use up www.twse.com.tw's turns. */
export const twseOpenapiLimiter = createRateLimiter({
  limit: 4,
  windowMs: 10_000,
  store: sharedLimiterStore('tickside:limiter:twse-openapi'),
})
