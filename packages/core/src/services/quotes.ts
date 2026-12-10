import { extendedQuoteOf } from '../compute/extended-hours'
import { fetchMisQuotes } from '../data/sources/mis/stock-info'
import { fetchTaifexMisQuotes, hasTaifexQuote } from '../data/sources/taifex/mis-quotes'
import { fetchYahooQuotes } from '../data/sources/yahoo/stock-list'
import { venueOf, type InstrumentId } from '../domain/instrument'
import { activeSession, MARKETS, zonedClock } from '../domain/market'
import type { ExtendedTrade, Quote } from '../domain/quote'

export type QuoteSource = 'mis' | 'yahoo'

/**
 * Quotes are fetched in groups, one batched request per group: Taiwan securities and indices
 * (`tw`), and everything else (`other`: futures, US). Each group polls on its own markets' hours
 * and has its own fallback.
 */
export type QuoteGroupKey = 'tw' | 'other'

export function quoteGroupOf(id: InstrumentId): QuoteGroupKey {
  const venue = venueOf(id)
  return venue === 'tse' || venue === 'otc' ? 'tw' : 'other'
}

/**
 * Yahoo first for every group (ADR 0018): MIS's continuous-session snapshots lag Yahoo by tens of
 * seconds, and its last-trade field can be minutes old (data-sources §1.1). MIS stays as the
 * fallback for Taiwan securities; futures and US stocks have no second source.
 */
const ROUTES: Record<QuoteGroupKey, { primary: QuoteSource; fallback?: QuoteSource }> = {
  tw: { primary: 'yahoo', fallback: 'mis' },
  other: { primary: 'yahoo' },
}

type QuoteFetcher = (
  ids: InstrumentId[],
  signal?: AbortSignal,
) => Promise<Record<InstrumentId, Quote>>

const FETCHERS: Record<QuoteSource, QuoteFetcher> = { mis: fetchMisQuotes, yahoo: fetchYahooQuotes }

export interface QuoteGroup {
  quotes: Record<InstrumentId, Quote>
  /**
   * The source that answered. Quote times are comparable only within one source (MIS's snapshot
   * time, Yahoo's last-trade time), so a caller guarding against older snapshots compares
   * answers of the same source only.
   */
  source: QuoteSource
  /** Set when the primary source failed and these quotes came from the fallback. */
  fallback?: { from: QuoteSource; to: QuoteSource; reason: string }
}

export interface QuoteOptions {
  /**
   * Outside the US regular session, attach US securities' last extended-hours trade from Nasdaq
   * (ADR 0016). Opt-in: the caller needs access to api.nasdaq.com (the extension holds it as an
   * optional host permission) and must show the price as extended, beside the regular close.
   */
  extendedHours?: boolean
}

/**
 * One batched request for ids of one group, falling back to the group's second source when the
 * first fails. Throws the primary source's error when the fallback fails too.
 */
export async function fetchQuoteGroup(
  group: QuoteGroupKey,
  ids: InstrumentId[],
  signal?: AbortSignal,
  now: Date = new Date(),
  options: QuoteOptions = {},
): Promise<QuoteGroup> {
  const { primary: source, fallback: to } = ROUTES[group]
  try {
    const quotes = await FETCHERS[source](ids, signal)
    if (source === 'yahoo') {
      await Promise.all([
        fillFuturesGaps(quotes, signal, now),
        options.extendedHours ? attachExtended(quotes, signal, now) : undefined,
      ])
    }
    return { quotes, source }
  } catch (error) {
    if (!to || signal?.aborted) throw error
    try {
      const quotes = await FETCHERS[to](ids, signal)
      return { quotes, source: to, fallback: { from: source, to, reason: messageOf(error) } }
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

/** Quotes for any mix of venues: one request per group, each with its fallback. */
export async function fetchQuoteBatch(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
  options: QuoteOptions = {},
): Promise<QuoteBatch> {
  const groups = new Map<QuoteGroupKey, InstrumentId[]>()
  for (const id of new Set(ids)) {
    const group = quoteGroupOf(id)
    groups.set(group, [...(groups.get(group) ?? []), id])
  }
  const batch: QuoteBatch = { quotes: {}, failed: [], fallbacks: [] }
  await Promise.all(
    [...groups].map(async ([group, members]) => {
      try {
        const result = await fetchQuoteGroup(group, members, signal, new Date(), options)
        Object.assign(batch.quotes, result.quotes)
        if (result.fallback) batch.fallbacks.push({ ...result.fallback, ids: members })
      } catch (error) {
        batch.failed.push({ source: ROUTES[group].primary, ids: members, reason: messageOf(error) })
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

/** Extended-hours prices are extra: the whole lookup gets this long, then the quotes go out. */
const EXTENDED_TIMEOUT_MS = 3_000

/**
 * Outside the US regular session, US quotes get their last pre-market, post-market or overnight
 * trade from Nasdaq (ADR 0016) beside the regular figures, which stay as they are. The change is
 * against the quote's own price, so only a quote holding the close the trade follows gets one.
 * Best effort: what Nasdaq answers within the deadline is attached, a failure leaves the quotes
 * without it.
 */
async function attachExtended(
  quotes: Record<InstrumentId, Quote>,
  signal: AbortSignal | undefined,
  now: Date,
): Promise<void> {
  if (activeSession(MARKETS.us, now)) return
  const ids = Object.values(quotes)
    .filter((quote) => venueOf(quote.id) === 'us')
    .map((quote) => quote.id)
  if (ids.length === 0) return
  const deadline = AbortSignal.timeout(EXTENDED_TIMEOUT_MS)
  let trades: Record<InstrumentId, ExtendedTrade>
  try {
    // Loaded on first use: a bundle that splits chunks (the popup) loads it only for a caller
    // that opts in; a single-file bundle (the background) still contains it.
    const { fetchNasdaqExtended } = await import('../data/sources/nasdaq/watchlist')
    trades = await fetchNasdaqExtended(ids, signal ? AbortSignal.any([signal, deadline]) : deadline)
  } catch (error) {
    if (signal?.aborted) throw error
    return // The regular quotes stand on their own; the next request tries again.
  }
  for (const id of ids) {
    const extended = extendedQuoteOf(quotes[id]!, trades[id])
    if (extended) quotes[id] = { ...quotes[id]!, extended }
  }
}

/** `SourceError` messages already read `[source] kind: detail`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
