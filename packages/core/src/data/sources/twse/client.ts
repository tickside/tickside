import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const TWSE_SOURCE = 'twse'
export const TWSE_OPENAPI = 'https://openapi.twse.com.tw/v1'

const starts = sharedLimiterStore('tickside:limiter:twse')
/** Bulk end-of-day datasets fetched at most a few times a day; the limit only guards bugs. */
export const twseLimiter = createRateLimiter({ limit: 4, windowMs: 10_000, store: starts })
/**
 * The ex-dividend tables take 1 to 20 seconds, some days over a minute (data-sources §19): on the
 * same budget, but not in the way of everything else that is asked of the host.
 */
export const twseSlowLimiter = createRateLimiter({ limit: 4, windowMs: 10_000, store: starts })

/** openapi.twse.com.tw is a host of its own, so its files do not use up www.twse.com.tw's turns. */
export const twseOpenapiLimiter = createRateLimiter({
  limit: 4,
  windowMs: 10_000,
  store: sharedLimiterStore('tickside:limiter:twse-openapi'),
})
