import type { PriceLevel, Quote } from '@tickside/core/domain/quote'

/** The book's limit prices: the board-lot quote's, or the odd-lot book's (the same limits). */
export type BookLimits = Pick<Quote, 'limitUp' | 'limitDown'>

/**
 * Whether a level sits at the limit up or down price, for the inverted mark (same as 明細 and
 * 分價). The 市價 level has no price of its own and is never marked; nor is anything when the
 * quote carries no limits (indices, futures without them).
 */
export function levelLimit(
  level: PriceLevel | undefined,
  limits: BookLimits,
): 'up' | 'down' | null {
  if (!level || level.price === 'market') return null
  if (limits.limitUp !== null && level.price >= limits.limitUp) return 'up'
  if (limits.limitDown !== null && level.price <= limits.limitDown) return 'down'
  return null
}
