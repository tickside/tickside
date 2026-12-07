import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'

export const TAIFEX_SOURCE = 'taifex'
export const TAIFEX_OPENAPI = 'https://openapi.taifex.com.tw/v1'

/** Post-close datasets fetched a few times a day; the limit only guards bugs. */
export const taifexLimiter = createRateLimiter({
  limit: 4,
  windowMs: 10_000,
  store: sharedLimiterStore('tickside:limiter:taifex'),
})

/** TAIFEX dates are `YYYYMMDD`. */
export function taifexDate(yyyymmdd: string): string {
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`
}

/** TAIFEX numbers are strings, sometimes with thousands separators. */
export function taifexNumber(text: string): number {
  const value = Number(text.replaceAll(',', ''))
  if (!Number.isFinite(value) || text.trim() === '') throw new TypeError(`not a number: ${text}`)
  return value
}
