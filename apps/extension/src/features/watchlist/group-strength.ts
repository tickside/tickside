import { groupBreadth, type GroupBreadth } from '@tickside/core/compute/group-breadth'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import type { Quote } from '@tickside/core/domain/quote'

/**
 * A watchlist group read as one sector would be (DESIGN.md「整組漲跌」): the user's own grouping
 * (ABF 載板, which Yahoo has no concept for) gets the breadth a concept page has, from the quotes
 * the list already holds. Only Taiwan stocks and ETFs count: an index, a future or a US stock has
 * other price limits and hours, and a warrant's leveraged moves would drag an equal-weighted mean.
 */

/** Fewer than this and the rows say it all. */
export const BREADTH_MIN = 3

export interface WatchlistBreadth {
  breadth: GroupBreadth
  /** Taiwan stocks and ETFs with a quote (the untraded among them are `total - breadth.traded`). */
  total: number
  /**
   * Every other member, so `total + others` is the group's size: indices, futures, US securities,
   * warrants and other Taiwan codes, and stocks whose quote has not arrived.
   */
  others: number
}

/**
 * A Taiwan stock (four digits, a letter for preferred shares: 2881A), an ETF (00…: 0050,
 * 00632R) or a TDR (91…: 911868). Warrants (six characters: 03001P, 710204), ETNs and the
 * rest are left out.
 */
export function isTaiwanStockOrEtf(id: InstrumentId): boolean {
  const venue = venueOf(id)
  if ((venue !== 'tse' && venue !== 'otc') || isIndex(id)) return false
  const code = id.slice(id.indexOf(':') + 1)
  return /^\d{4}[A-Z]?$/.test(code) || code.startsWith('00') || /^91\d{4}$/.test(code)
}

/** The group's breadth, or `null` with fewer than `BREADTH_MIN` Taiwan stocks and ETFs quoted. */
export function watchlistBreadth(
  items: readonly InstrumentId[],
  quotes: Partial<Record<InstrumentId, Quote>>,
): WatchlistBreadth | null {
  const quoted = items.filter(isTaiwanStockOrEtf).flatMap((id) => {
    const quote = quotes[id]
    return quote ? [quote] : []
  })
  if (quoted.length < BREADTH_MIN) return null
  return {
    breadth: groupBreadth(quoted),
    total: quoted.length,
    others: items.length - quoted.length,
  }
}
