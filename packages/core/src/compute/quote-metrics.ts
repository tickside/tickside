import type { Quote } from '../domain/quote'

/** Day range relative to the previous close, e.g. 0.035 for a 3.5 % swing. */
export function amplitude(quote: Quote): number | null {
  if (quote.high === null || quote.low === null || quote.prevClose === 0) return null
  return (quote.high - quote.low) / quote.prevClose
}

export type LimitState = 'limit-up' | 'limit-down' | null

/** Whether the last trade sits at a daily price limit (Taiwan stocks and futures have them). */
export function limitState(quote: Quote): LimitState {
  if (quote.price === null) return null
  if (quote.limitUp !== null && quote.price >= quote.limitUp) return 'limit-up'
  if (quote.limitDown !== null && quote.price <= quote.limitDown) return 'limit-down'
  return null
}
