import { venueOf, type InstrumentId } from '../../domain/instrument'
import type { Quote } from '../../domain/quote'

import { fetchMisQuotes } from './mis/stock-info'
import { fetchYahooQuotes } from './yahoo/stock-list'

export type QuoteSource = 'mis' | 'yahoo'

/** TWSE/TPEx come from MIS (closest to real time); futures and US stocks from Yahoo. */
export function quoteSourceOf(id: InstrumentId): QuoteSource {
  const venue = venueOf(id)
  return venue === 'tse' || venue === 'otc' ? 'mis' : 'yahoo'
}

export const QUOTE_FETCHERS: Record<
  QuoteSource,
  (ids: InstrumentId[], signal?: AbortSignal) => Promise<Record<InstrumentId, Quote>>
> = {
  mis: fetchMisQuotes,
  yahoo: fetchYahooQuotes,
}

/**
 * Quotes for any mix of venues, one batched request per source. A failing source leaves its
 * instruments out of the result instead of failing the others (the background uses this).
 */
export async function fetchQuotes(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Partial<Record<InstrumentId, Quote>>> {
  const groups: Record<QuoteSource, InstrumentId[]> = { mis: [], yahoo: [] }
  for (const id of new Set(ids)) groups[quoteSourceOf(id)].push(id)
  const results = await Promise.allSettled(
    (['mis', 'yahoo'] as const)
      .filter((source) => groups[source].length > 0)
      .map((source) => QUOTE_FETCHERS[source](groups[source], signal)),
  )
  return Object.assign({}, ...results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])))
}
