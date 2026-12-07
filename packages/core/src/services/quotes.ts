import { fetchMisQuotes } from '../data/sources/mis/stock-info'
import { fetchYahooQuotes } from '../data/sources/yahoo/stock-list'
import { venueOf, type InstrumentId } from '../domain/instrument'
import type { Quote } from '../domain/quote'

export type QuoteSource = 'mis' | 'yahoo'

/** TWSE/TPEx come from MIS (closest to real time); futures and US stocks from Yahoo. */
export function quoteSourceOf(id: InstrumentId): QuoteSource {
  const venue = venueOf(id)
  return venue === 'tse' || venue === 'otc' ? 'mis' : 'yahoo'
}

type QuoteFetcher = (
  ids: InstrumentId[],
  signal?: AbortSignal,
) => Promise<Record<InstrumentId, Quote>>

const FETCHERS: Record<QuoteSource, QuoteFetcher> = { mis: fetchMisQuotes, yahoo: fetchYahooQuotes }

/**
 * Where a source's instruments go when it fails. Yahoo also quotes Taiwan securities and the
 * TAIEX / TPEx indices, a little slower and without MIS's market-order queue.
 */
const FALLBACK: Partial<Record<QuoteSource, QuoteSource>> = { mis: 'yahoo' }

export interface QuoteGroup {
  quotes: Record<InstrumentId, Quote>
  /** Set when the primary source failed and these quotes came from the fallback. */
  fallback?: { from: QuoteSource; to: QuoteSource; reason: string }
}

/**
 * One batched request for ids that share `source`, falling back to the next source when it
 * fails. Throws the primary source's error when the fallback fails too.
 */
export async function fetchQuoteGroup(
  source: QuoteSource,
  ids: InstrumentId[],
  signal?: AbortSignal,
): Promise<QuoteGroup> {
  try {
    return { quotes: await FETCHERS[source](ids, signal) }
  } catch (error) {
    const to = FALLBACK[source]
    if (!to || signal?.aborted) throw error
    try {
      const quotes = await FETCHERS[to](ids, signal)
      return { quotes, fallback: { from: source, to, reason: messageOf(error) } }
    } catch {
      throw error
    }
  }
}

export interface QuoteBatch {
  quotes: Partial<Record<InstrumentId, Quote>>
  /** Groups whose sources all failed; a failing group does not hide the others. */
  failed: { source: QuoteSource; ids: InstrumentId[]; reason: string }[]
  fallbacks: (NonNullable<QuoteGroup['fallback']> & { ids: InstrumentId[] })[]
}

/** Quotes for any mix of venues: one request per source, each with its fallback. */
export async function fetchQuoteBatch(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<QuoteBatch> {
  const groups = new Map<QuoteSource, InstrumentId[]>()
  for (const id of new Set(ids)) {
    const source = quoteSourceOf(id)
    groups.set(source, [...(groups.get(source) ?? []), id])
  }
  const batch: QuoteBatch = { quotes: {}, failed: [], fallbacks: [] }
  await Promise.all(
    [...groups].map(async ([source, group]) => {
      try {
        const result = await fetchQuoteGroup(source, group, signal)
        Object.assign(batch.quotes, result.quotes)
        if (result.fallback) batch.fallbacks.push({ ...result.fallback, ids: group })
      } catch (error) {
        batch.failed.push({ source, ids: group, reason: messageOf(error) })
      }
    }),
  )
  return batch
}

/** `SourceError` messages already read `[source] kind: detail`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
