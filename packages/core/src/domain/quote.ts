import type { InstrumentId } from './instrument'

export interface PriceLevel {
  /**
   * `'market'` is the queue of market orders (市價), which MIS lists ahead of the priced levels;
   * it is what sits on a stock locked at its limit (data-sources.md §1.1).
   */
  price: number | 'market'
  /** Lots (張) for securities. */
  size: number
}

export interface Quote {
  id: InstrumentId
  name: string
  /** Last traded price; `null` before the first trade of the day. */
  price: number | null
  prevClose: number
  open: number | null
  high: number | null
  low: number | null
  /** Accumulated volume in lots (張); for indices, the source's own unit. */
  volume: number | null
  limitUp: number | null
  limitDown: number | null
  bids: PriceLevel[]
  asks: PriceLevel[]
  /** Exchange timestamp of the quote (epoch ms). */
  time: number
  /**
   * The last US trade outside regular hours (docs/decisions/0016-us-extended-hours.md), shown
   * beside the regular figures above, which it never replaces.
   */
  extended?: ExtendedQuote
}

/** A US trade from pre-market, post-market or the overnight session. */
export interface ExtendedTrade {
  /** The extended session the trade fell in (`MARKETS.us`): 盤前, 盤後 or 夜間. */
  session: string
  price: number
  /** Epoch ms of the trade, to the minute. */
  time: number
}

/** An extended-hours trade set against the regular close its quote shows. */
export interface ExtendedQuote extends ExtendedTrade {
  /** `price` minus the quote's own `price`, the latest regular close before the trade. */
  change: number
}

/** What one background check saw for an instrument (kept a few minutes for alert metrics). */
export interface QuoteSample {
  /** Check time (epoch ms). */
  t: number
  price: number | null
  high: number | null
  low: number | null
  atLimitUp: boolean
}

export function change(quote: Quote): number | null {
  return quote.price === null ? null : quote.price - quote.prevClose
}

export function changeRatio(quote: Quote): number | null {
  const diff = change(quote)
  return diff === null || quote.prevClose === 0 ? null : diff / quote.prevClose
}

/**
 * Keeps whichever quote is newer per id. Upstreams occasionally serve an older snapshot after a
 * newer one; without this the displayed price jumps backwards. Only meaningful between answers of
 * one source: `time` is MIS's snapshot time but Yahoo's last-trade time. An incoming quote without
 * a time (no trade today yet) is taken as it is, never outranked by an earlier day's quote.
 */
export function mergeNewer(
  previous: Readonly<Record<InstrumentId, Quote>> | undefined,
  next: Record<InstrumentId, Quote>,
): Record<InstrumentId, Quote> {
  if (!previous) return next
  const merged: Record<InstrumentId, Quote> = {}
  for (const quote of Object.values(next)) {
    const old = previous[quote.id]
    const base = old && quote.time > 0 && old.time > quote.time ? old : quote
    // The extended price has its own clock. One missing from a response (Nasdaq is best effort)
    // stays until a regular trade is newer than it: the next regular session has begun.
    const candidates = [quote.extended, old?.extended].filter((x) => x !== undefined)
    const newest = candidates.toSorted((a, b) => b.time - a.time)[0]
    const extended = newest && newest.time > base.time ? newest : undefined
    merged[quote.id] = base.extended === extended ? base : withExtended(base, extended)
  }
  return merged
}

function withExtended(quote: Quote, extended: ExtendedQuote | undefined): Quote {
  const { extended: _, ...rest } = quote
  return extended ? { ...rest, extended } : rest
}
