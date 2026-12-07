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
 * newer one; without this the displayed price jumps backwards.
 */
export function mergeNewer(
  previous: Readonly<Record<InstrumentId, Quote>> | undefined,
  next: Record<InstrumentId, Quote>,
): Record<InstrumentId, Quote> {
  if (!previous) return next
  const merged: Record<InstrumentId, Quote> = {}
  for (const quote of Object.values(next)) {
    const old = previous[quote.id]
    merged[quote.id] = old && old.time > quote.time ? old : quote
  }
  return merged
}
