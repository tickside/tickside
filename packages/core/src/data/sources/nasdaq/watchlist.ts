import { z } from 'zod/mini'

import { toNasdaqSymbol, type InstrumentId } from '../../../domain/instrument'
import { activeSession, MARKETS, zonedClock } from '../../../domain/market'
import type { ExtendedTrade } from '../../../domain/quote'

import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { NASDAQ_API, NASDAQ_SOURCE, nasdaqLimiter } from './client'

/** Nasdaq quotes at most 20 symbols a request; more are dropped (verified 2026-12-08). */
const BATCH = 20

/** Every symbol is asked with its asset class; a wrong class gets the symbol rejected. */
export type NasdaqAssetClass = 'stocks' | 'etf'

const text = z.optional(z.nullable(z.string()))
const watchlistSchema = z.object({
  data: z.nullable(
    rowsOf(
      z.object({
        symbol: z.string(),
        lastSalePrice: text,
        lastTradeTimestamp: text,
        assetClass: text,
      }),
      { source: NASDAQ_SOURCE, list: 'watchlist' },
    ),
  ),
  status: z.object({
    rCode: z.number(),
    bCodeMessage: z.optional(
      z.nullable(z.array(z.object({ code: z.number(), errorMessage: z.string() }))),
    ),
  }),
})
export { watchlistSchema as nasdaqWatchlistSchema }

/** `$1,234.5678`, `-7,635.00`, `+1.32` → number; `null` for anything else. */
function amount(value: string | null | undefined): number | null {
  const n = Number((value ?? '').replaceAll(/[$,+]/g, ''))
  return value && value.trim() !== '' && Number.isFinite(n) ? n : null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * `Dec 8, 2026 5:21 AM ET` → epoch ms. This is the trade time, to the minute; the sibling
 * `lastTradeTimestampDateTime` is the request time, the same for every row (frontier §2.2).
 */
export function nasdaqTradeTime(value: string | null | undefined): number | null {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2}) (AM|PM) ET$/.exec(value ?? '')
  const month = m ? MONTHS.indexOf(m[1]!) : -1
  if (!m || month < 0) return null
  const hour = (Number(m[4]) % 12) + (m[6] === 'PM' ? 12 : 0)
  // New York wall time to an instant: read the zone's offset at the naive UTC instant.
  const naive = Date.UTC(Number(m[3]), month, Number(m[2]), hour, Number(m[5]))
  const clock = zonedClock(new Date(naive), MARKETS.us.timeZone)
  const shown = Date.parse(`${clock.date}T00:00:00Z`) + clock.minutes * 60_000
  return naive + (naive - shown)
}

/** The symbols a response rejected (`Symbol not exists or bad symbol. SPY`). */
function rejectedSymbols(response: z.infer<typeof watchlistSchema>): string[] {
  return (response.status.bCodeMessage ?? []).flatMap((message) => {
    const match = /bad symbol\. (\S+)$/.exec(message.errorMessage)
    return match ? [match[1]!.toUpperCase()] : []
  })
}

/**
 * The last trade of each symbol, when it fell in an extended session of `MARKETS.us`; a symbol
 * whose last trade was in regular hours (nothing traded since the close) gets nothing.
 *
 * No change is taken from Nasdaq: `netChange` is against the close before the last trade's
 * trading day, which for a symbol last traded in the previous evening's post-market is that whole
 * day's change, and `previousClosePrice` can be older still (data-sources §1.4). The caller sets
 * the price against the regular close it already has.
 */
export function normalizeNasdaqWatchlist(
  response: z.infer<typeof watchlistSchema>,
): Map<string, ExtendedTrade> {
  const result = new Map<string, ExtendedTrade>()
  for (const row of response.data ?? []) {
    const price = amount(row.lastSalePrice)
    const time = nasdaqTradeTime(row.lastTradeTimestamp)
    if (price === null || time === null) continue
    const session = activeSession(MARKETS.us, new Date(time), { extended: true })
    if (!session || session.kind !== 'extended') continue
    result.set(row.symbol.toUpperCase(), { session: session.name, price, time })
  }
  return result
}

/** What each symbol turned out to be, as Nasdaq confirmed it, so later requests ask right. */
const learnedClass = new Map<string, NasdaqAssetClass>()
/** Symbols rejected as both a stock and an ETF (not on Nasdaq's list), skipped until then. */
const unknownUntil = new Map<string, number>()
const UNKNOWN_FOR_MS = 60 * 60_000

/** Forgets what earlier requests learned; tests only. */
export function resetNasdaqClasses(): void {
  learnedClass.clear()
  unknownUntil.clear()
}

type Asked = readonly [symbol: string, assetClass: NasdaqAssetClass]

async function requestBatch(
  asked: readonly Asked[],
  signal: AbortSignal | undefined,
): Promise<{ trades: Map<string, ExtendedTrade>; rejected: string[] }> {
  const query = asked
    .map(
      ([symbol, assetClass]) =>
        `symbol=${encodeURIComponent(`${symbol.toLowerCase()}|${assetClass}`)}`,
    )
    .join('&')
  const url = `${NASDAQ_API}/quote/watchlist?${query}`
  const response = await requestJson(url, watchlistSchema, {
    source: NASDAQ_SOURCE,
    signal,
    limiter: nasdaqLimiter,
  })
  const rejected = rejectedSymbols(response)
  // 400 when every symbol was rejected; anything else is an upstream failure.
  if (response.status.rCode !== 200 && rejected.length === 0) {
    throw new SourceError('upstream', NASDAQ_SOURCE, `rCode ${response.status.rCode}`, { url })
  }
  for (const row of response.data ?? []) {
    const symbol = row.symbol.toUpperCase()
    if (row.assetClass === 'ETF') learnedClass.set(symbol, 'etf')
    else if (row.assetClass === 'STOCKS') learnedClass.set(symbol, 'stocks')
  }
  return { trades: normalizeNasdaqWatchlist(response), rejected }
}

/**
 * The last extended-hours trade of US securities, 20 to a request. The asset class is not known
 * beforehand, so a symbol is asked as a stock first and, if Nasdaq rejects it, once more as an ETF
 * (a wrong class drops only that symbol, verified 2026-12-08); the class Nasdaq reports is
 * remembered for the life of the page or process. Indices and symbols Nasdaq does not know are
 * left out.
 *
 * A failed request loses only its own batch: the others' trades are returned, so one deadline in
 * `signal` bounds the whole call. Throws only when no request succeeded.
 */
export async function fetchNasdaqExtended(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, ExtendedTrade>> {
  const now = Date.now()
  const bySymbol = new Map<string, InstrumentId>()
  for (const id of ids) {
    const symbol = toNasdaqSymbol(id)?.toUpperCase()
    if (symbol && (unknownUntil.get(symbol) ?? 0) <= now) bySymbol.set(symbol, id)
  }
  const trades = new Map<string, ExtendedTrade>()
  const errors: unknown[] = []
  let answered = 0
  async function ask(asked: readonly Asked[]): Promise<string[]> {
    const rejected: string[] = []
    for (let i = 0; i < asked.length; i += BATCH) {
      if (signal?.aborted) break
      try {
        const batch = await requestBatch(asked.slice(i, i + BATCH), signal)
        answered++
        for (const [symbol, trade] of batch.trades) trades.set(symbol, trade)
        rejected.push(...batch.rejected)
      } catch (error) {
        errors.push(error)
      }
    }
    return rejected
  }
  const first = [...bySymbol.keys()].map((symbol): Asked => [
    symbol,
    learnedClass.get(symbol) ?? 'stocks',
  ])
  const rejected = new Set(await ask(first))
  // Asked as a stock only by default (not confirmed as one): worth one try as an ETF.
  const retry = first.filter(
    ([symbol, cls]) => rejected.has(symbol) && cls === 'stocks' && !learnedClass.has(symbol),
  )
  const unknown = [
    ...first.filter(([symbol]) => rejected.has(symbol) && !retry.some(([s]) => s === symbol)),
    ...(await ask(retry.map(([symbol]): Asked => [symbol, 'etf']))).map((symbol): Asked => [
      symbol,
      'etf',
    ]),
  ]
  for (const [symbol] of unknown) {
    learnedClass.delete(symbol)
    unknownUntil.set(symbol, now + UNKNOWN_FOR_MS)
  }
  if (answered === 0 && errors.length > 0) throw errors[0]
  const result: Record<InstrumentId, ExtendedTrade> = {}
  for (const [symbol, trade] of trades) {
    const id = bySymbol.get(symbol)
    if (id) result[id] = trade
  }
  return result
}
