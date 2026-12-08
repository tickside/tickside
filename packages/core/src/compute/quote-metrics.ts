import type { OrderFlow } from '../domain/fundamentals'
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

/**
 * Futures minus spot in index points (正價差 when positive). Outside the spot session this
 * compares against the spot close, which the caller should say: the night session's "basis" is
 * the move since the close plus the basis at the close.
 */
export function basis(futures: Quote, spot: Quote): number | null {
  if (futures.price === null || spot.price === null) return null
  return futures.price - spot.price
}

/**
 * Today's volume over the previous trading day's (今量／昨量), e.g. 0.6 at midday. Not
 * time-adjusted, so it rises through the session. Both volumes must be in the same unit and
 * cover the same session: a futures quote in the night session counts only the night.
 */
export function volumeVsPrevious(volume: number | null, prevVolume: number | null): number | null {
  if (volume === null || prevVolume === null || prevVolume <= 0) return null
  return volume / prevVolume
}

/** Cumulative bid volume over ask volume (委買／委賣), from a market's or contract's order flow. */
export function bidAskRatio(flow: OrderFlow): number | null {
  return flow.askVolume > 0 ? flow.bidVolume / flow.askVolume : null
}

/**
 * A live price against an ETF's estimated NAV, minus one (折溢價). The issuer's own premium is
 * against the price it last saw; this one uses a fresher quote.
 */
export function premiumToNav(price: number | null, nav: number): number | null {
  if (price === null || nav <= 0) return null
  return price / nav - 1
}
