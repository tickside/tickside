import { fetchMisQuotes } from '../data/sources/mis/stock-info'
import { fetchTaifexMisQuotes, hasTaifexQuote } from '../data/sources/taifex/mis-quotes'
import { fetchYahooQuotes } from '../data/sources/yahoo/stock-list'
import { venueOf, type InstrumentId } from '../domain/instrument'
import { zonedClock } from '../domain/market'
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
  now: Date = new Date(),
): Promise<QuoteGroup> {
  try {
    const quotes = await FETCHERS[source](ids, signal)
    if (source === 'yahoo') await fillFuturesGaps(quotes, signal, now)
    return { quotes }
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

/**
 * Whether `now` is between the futures day close (13:45) and the night open (15:00) on a weekday,
 * Taipei: the only time Yahoo is known to drop the futures price (roadmap, verified 2026-12-08).
 */
export function inFuturesGap(now: Date): boolean {
  const { weekday, minutes } = zonedClock(now, 'Asia/Taipei')
  return weekday >= 1 && weekday <= 5 && minutes >= 13 * 60 + 45 && minutes < 15 * 60
}

/** A gap fill must not hold up the rest of the group for long. */
const GAP_FILL_TIMEOUT_MS = 3_000

/**
 * Yahoo drops the near-month futures price to `"-"` from 14:41 until the night session opens at
 * 15:00. In that window only, futures Yahoo leaves without a price get the day session's last
 * trade from TAIFEX's own quote page. Outside it a missing price means no trade (a thin contract),
 * which TAIFEX cannot fill either. Best effort: a TAIFEX failure keeps Yahoo's quote.
 */
async function fillFuturesGaps(
  quotes: Record<InstrumentId, Quote>,
  signal: AbortSignal | undefined,
  now: Date,
): Promise<void> {
  if (!inFuturesGap(now)) return
  const gaps = Object.values(quotes)
    .filter((quote) => quote.price === null && hasTaifexQuote(quote.id))
    .map((quote) => quote.id)
  if (gaps.length === 0) return
  try {
    const filled = await fetchTaifexMisQuotes(gaps, 'day', signal, GAP_FILL_TIMEOUT_MS)
    for (const id of gaps) {
      const taifex = filled[id]
      if (taifex?.price != null) quotes[id] = { ...taifex, name: quotes[id]!.name }
    }
  } catch {
    // Keep Yahoo's priceless quote; the next poll tries again.
  }
}

/** `SourceError` messages already read `[source] kind: detail`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
