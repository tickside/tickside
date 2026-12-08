import { fetchMisQuotes } from '../data/sources/mis/stock-info'
import { fetchNasdaqExtended } from '../data/sources/nasdaq/watchlist'
import { fetchTaifexMisQuotes, hasTaifexQuote } from '../data/sources/taifex/mis-quotes'
import { fetchYahooQuotes } from '../data/sources/yahoo/stock-list'
import { venueOf, type InstrumentId } from '../domain/instrument'
import { activeSession, MARKETS, regularSessions, zonedClock } from '../domain/market'
import { nyseHolidays } from '../domain/us-holidays'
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

export interface QuoteOptions {
  /**
   * Outside the US regular session, attach US securities' last extended-hours trade from Nasdaq
   * (ADR 0016). Opt-in: the caller needs access to api.nasdaq.com (the extension holds it as an
   * optional host permission) and must show the price as extended, beside the regular close.
   */
  extendedHours?: boolean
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
  options: QuoteOptions = {},
): Promise<QuoteGroup> {
  try {
    const quotes = await FETCHERS[source](ids, signal)
    if (source === 'yahoo') {
      await Promise.all([
        fillFuturesGaps(quotes, signal, now),
        options.extendedHours ? attachExtended(quotes, signal, now) : undefined,
      ])
    }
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
  options: QuoteOptions = {},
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
        const result = await fetchQuoteGroup(source, group, signal, new Date(), options)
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

/** Extended-hours prices are extra: the whole lookup gets this long, then the quotes go out. */
const EXTENDED_TIMEOUT_MS = 3_000

/** The US regular session's close, in minutes after midnight New York time. */
const US_CLOSE = regularSessions(MARKETS.us)[0]!.close

/** A day later or earlier, `YYYY-MM-DD`. */
function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function usTradingDay(day: string): boolean {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  return weekday !== 0 && weekday !== 6 && !nyseHolidays(Number(day.slice(0, 4))).has(day)
}

/**
 * Whether `quote` holds the regular close an extended trade at `tradeTime` follows: the last
 * regular session that ended before it (盤後 follows the same day's, 盤前 and 夜間 the previous
 * trading day's), and complete. Yahoo's quotes lag about 15 minutes, so just after 16:00 the
 * quote can still be mid-session; one an hour older than the trade is taken as that day's last
 * (an early close at 13:00, a halted stock).
 */
export function followsRegularClose(quote: Pick<Quote, 'time'>, tradeTime: number): boolean {
  const { timeZone } = MARKETS.us
  const trade = zonedClock(new Date(tradeTime), timeZone)
  let day = trade.minutes >= US_CLOSE ? trade.date : shiftDay(trade.date, -1)
  while (!usTradingDay(day)) day = shiftDay(day, -1)
  const regular = zonedClock(new Date(quote.time), timeZone)
  return (
    regular.date === day && (regular.minutes >= US_CLOSE || tradeTime - quote.time >= 60 * 60_000)
  )
}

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
  let trades: Awaited<ReturnType<typeof fetchNasdaqExtended>>
  try {
    trades = await fetchNasdaqExtended(ids, signal ? AbortSignal.any([signal, deadline]) : deadline)
  } catch (error) {
    if (signal?.aborted) throw error
    return // The regular quotes stand on their own; the next request tries again.
  }
  for (const id of ids) {
    const quote = quotes[id]!
    const trade = trades[id]
    if (!trade || quote.price === null || !followsRegularClose(quote, trade.time)) continue
    quotes[id] = { ...quote, extended: { ...trade, change: trade.price - quote.price } }
  }
}

/** `SourceError` messages already read `[source] kind: detail`. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
