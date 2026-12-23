import { EventsError, EventsExtension } from '@modelcontextprotocol/server/ext/events'
import { z } from 'zod'

import { isInstrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  inPreOpenAuction,
  isQuoteWindow,
  marketDate,
  marketOf,
  marketPhase,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import { changeRatio, type Quote } from '@tickside/core/domain/quote'

import type { MarketData, QuoteBatch } from './market-data'
import { isoInZone } from './time'
import { holidaysFor } from './tools'
import { percent } from './views'

/** How often a subscription looks at the price while its market can move. */
export const CHECK_INTERVAL_MS = 15_000
/** What a poll client is told to wait while it cannot; those checks ask no upstream. */
const CLOSED_POLL_MS = 60_000
/** A price flickering around the threshold is reported at most this often. */
const COOLDOWN_MS = 10 * 60_000
/** Subscriptions whose checks fall this close together share one request. */
const QUOTE_FRESH_MS = 10_000
/** An instrument no subscription has asked for in this long is no longer fetched for. */
const WATCHED_MS = 2 * 60_000

const priceReachedArgs = z.object({
  id: z
    .string()
    .refine(isInstrumentId, '商品 id 的格式是 venue:code，例如 tse:2330')
    .describe(
      '商品 id，格式 `venue:code`：上市 `tse:2330`、上櫃 `otc:6488`、加權指數 `tse:t00`、台指期近月 `fut:WTX&`、美股 `us:AAPL`。不確定時先用工具 search_instruments 查。',
    ),
  direction: z
    .enum(['above', 'below'])
    .describe('above：價格漲到門檻以上（含）；below：價格跌到門檻以下（含）'),
  price: z.number().positive().describe('門檻價；指數是點數'),
})
type PriceReachedArgs = { id: InstrumentId; direction: 'above' | 'below'; price: number }

const priceReachedPayload = z.object({
  id: z.string(),
  name: z.string(),
  direction: z.enum(['above', 'below']),
  threshold: z.number().describe('訂閱的門檻價'),
  price: z.number().describe('檢查當下的最近成交價'),
  currency: z.string(),
  changePercent: z.number().nullable().describe('相對昨收的漲跌幅，百分比'),
  marketStatus: z.string().describe('盤中、日盤、夜盤、收盤等'),
  quoteTime: z.string().describe('這筆成交的時間，市場當地時間'),
  observedAt: z.string().describe('tickside 取得這筆報價的時間，市場當地時間'),
  alreadyReached: z
    .boolean()
    .describe('true：訂閱當下，或訂閱後第一次取得當日報價時，就已經到價；false：訂閱期間才穿越'),
})

/** What events need of the market. */
export type EventData = Pick<MarketData, 'quotes' | 'holidays'>

/**
 * Where a subscription stands, carried by the client in its cursor: the server keeps nothing, so
 * a restarted process (or one started per poll) goes on from it.
 */
const cursorSchema = z.object({
  v: z.literal(1),
  /** The arguments it belongs to: a cursor sent with other arguments says nothing about them. */
  key: z.string(),
  /** When the subscription began (epoch ms): keeps its event ids apart from an earlier one's. */
  since: z.number(),
  /**
   * Whether the price was past the threshold on the last check; `null` before one could tell. A
   * return still inside the cool-down leaves it `false`, so it is reported once that ends.
   */
  held: z.boolean().nullable(),
  /** Events so far. */
  count: z.number().int().nonnegative(),
  /** When the last one was reported (epoch ms). */
  last: z.number().nullable(),
})
type Cursor = z.infer<typeof cursorSchema>

const encodeCursor = (cursor: Cursor) => Buffer.from(JSON.stringify(cursor)).toString('base64url')

function decodeCursor(text: string, key: string): Cursor | null {
  try {
    const cursor = cursorSchema.parse(JSON.parse(Buffer.from(text, 'base64url').toString()))
    return cursor.key === key ? cursor : null
  } catch {
    return null
  }
}

/**
 * One check. Reports when the price comes to be past the threshold: from the other side, or on the
 * first check if it already was. A return within the cool-down waits for its end, and is reported
 * then if the price is still there.
 */
function advance(cursor: Cursor, holds: boolean, now: number): { cursor: Cursor; fires: boolean } {
  if (!holds) return { cursor: { ...cursor, held: false }, fires: false }
  const cooled = cursor.last === null || now - cursor.last >= COOLDOWN_MS
  if (cursor.held === true || !cooled) return { cursor, fires: false }
  return { cursor: { ...cursor, held: true, count: cursor.count + 1, last: now }, fires: true }
}

/**
 * Quotes for all subscriptions together: when one needs a newer quote, every watched instrument
 * whose quote is as old comes in the same request, so upstream sees about one request per
 * interval however many subscriptions there are.
 */
function sharedQuotes(data: EventData, now: () => Date) {
  const entries = new Map<
    InstrumentId,
    { asked: number; fetched: number; batch: Promise<QuoteBatch> }
  >()
  return async (id: InstrumentId): Promise<{ batch: QuoteBatch; fetched: Date }> => {
    const at = now().getTime()
    const entry = entries.get(id)
    if (entry && at - entry.fetched < QUOTE_FRESH_MS) {
      entry.asked = at
      return { batch: await entry.batch, fetched: new Date(entry.fetched) }
    }
    for (const [other, { asked }] of entries) {
      if (at - asked >= WATCHED_MS) entries.delete(other)
    }
    const stale = [...entries].filter(([, e]) => at - e.fetched >= QUOTE_FRESH_MS)
    const batch = data.quotes([...new Set([id, ...stale.map(([other]) => other)])])
    for (const [, e] of stale) Object.assign(e, { fetched: at, batch })
    entries.set(id, { asked: at, fetched: at, batch })
    return { batch: await batch, fetched: new Date(at) }
  }
}

/**
 * The market's holidays while its regular session trades (with the padding after it, for late
 * closing prices), `null` while there is nothing to judge: closed, or in the opening auction, whose
 * prices are trials. Nights and weekends are ruled out before the calendar is asked for.
 */
async function openCalendar(
  data: EventData,
  id: InstrumentId,
  at: Date,
): Promise<HolidayCalendar | null> {
  const venue = venueOf(id)
  if (!isQuoteWindow(venue, at)) return null
  const holidays = await holidaysFor(data, venue, at)
  const open = isQuoteWindow(venue, at, holidays) && !inPreOpenAuction(marketOf(id), at, holidays)
  return open ? holidays : null
}

/**
 * The last trade's price as of `at`, when the quote was fetched; `null` before the day's first
 * trade (it is then an earlier day's), or fetched in the opening auction (then a trial).
 */
function priceToday(quote: Quote, at: Date, holidays: HolidayCalendar): number | null {
  const venue = venueOf(quote.id)
  if (inPreOpenAuction(marketOf(quote.id), at, holidays)) return null
  const traded = quote.time > 0 && marketDate(venue, new Date(quote.time)) === marketDate(venue, at)
  return traded ? quote.price : null
}

/**
 * Why `id` has no price to judge, if a source failed. MIS, the fallback, does not count as a
 * price: its last trade can be many minutes old while its time is current (data-sources §1.1), so
 * switching to it and back would look like crossings.
 */
function outage(batch: QuoteBatch, id: InstrumentId): string | undefined {
  const failed = batch.failed.find((f) => f.ids.includes(id))
  if (failed) return failed.reason
  const fallback = batch.fallbacks.find((f) => f.ids.includes(id))
  return fallback && `${fallback.reason}；備援 ${fallback.to} 的成交價可能過時，不拿來判斷`
}

/** The MCP Events extension (SEP-3415, ADR 0028) with tickside's event types. */
export function createEvents(data: EventData, now: () => Date): EventsExtension {
  const events = new EventsExtension({
    checkIntervalMs: CHECK_INTERVAL_MS,
    onerror: (error) => console.error(`[tickside] events: ${error.message}`),
  })
  const quotes = sharedQuotes(data, now)

  events.registerEvent('price.reached', {
    description:
      '一檔商品的成交價到達門檻。價格要先離開門檻再回來才會再通知，兩次至少間隔 10 分鐘；間隔內回到門檻的，滿 10 分鐘時若仍到價才通知。訂閱時（或訂閱後第一次取得當日報價時）已經到價，會通知一次並標 alreadyReached。只在正規交易時段約每 15 秒看一次最近成交價（不含美股盤前盤後；美股報價本身延遲約 15 分鐘）：兩次檢查之間或斷線期間到價又離開的，不會通知。資料僅供參考，不是投資建議。',
    inputSchema: priceReachedArgs,
    payloadSchema: priceReachedPayload,
    async check(_ctx, args: PriceReachedArgs, from) {
      const { id, direction, price: threshold } = args
      const at = now()
      const market = marketOf(id)
      const key = `${id}:${direction}:${threshold}`
      const reached = (price: number) =>
        direction === 'above' ? price >= threshold : price <= threshold
      const start = (): Cursor => ({
        v: 1,
        key,
        since: at.getTime(),
        held: null,
        count: 0,
        last: null,
      })

      const holidays = await openCalendar(data, id, at)
      if (from === null) {
        // Asked even while the market is closed: an instrument nobody quotes is refused here
        // rather than watched in silence. The fallback's word is enough for that, though not for
        // a price. When no source answers, nobody can tell: an ordinary error, which clients take
        // as transient and retry, rather than accepting without a word.
        const { batch, fetched } = await quotes(id)
        const quote = batch.quotes[id]
        const blind = outage(batch, id)
        if (!quote && batch.failed.some((f) => f.ids.includes(id))) {
          throw new Error(`資料來源失敗，還不能確認 ${id} 是否存在，請稍後重試：${blind}`)
        }
        if (!quote) {
          throw new EventsError('invalidParams', `來源沒有 ${id} 的報價：代號可能不存在。`)
        }
        // The SDK sends no events of this first call, so a price already there stays unjudged for
        // the next check to report; one that is not makes a later arrival a real crossing.
        const price = holidays && quote && !blind ? priceToday(quote, fetched, holidays) : null
        const held = price !== null && !reached(price) ? false : null
        return {
          events: [],
          cursor: encodeCursor({ ...start(), held }),
          nextPollMs: holidays ? CHECK_INTERVAL_MS : CLOSED_POLL_MS,
        }
      }
      const cursor = decodeCursor(from, key)
      if (!cursor) return { events: [], cursor: encodeCursor(start()), truncated: true }
      if (!holidays) return { events: [], cursor: from, nextPollMs: CLOSED_POLL_MS }

      const waiting = { events: [], cursor: from, nextPollMs: CHECK_INTERVAL_MS }
      const { batch, fetched } = await quotes(id)
      // A failure is an error the subscriber sees: a blind watch must not look like a quiet one.
      const blind = outage(batch, id)
      if (blind) throw new Error(`資料來源失敗：${blind}`)
      const quote = batch.quotes[id]
      if (!quote) throw new Error(`來源沒有回傳 ${id} 的報價。`)
      const price = priceToday(quote, fetched, holidays)
      if (price === null) return waiting

      const next = advance(cursor, reached(price), at.getTime())
      if (!next.fires) return { ...waiting, cursor: encodeCursor(next.cursor) }

      return {
        ...waiting,
        cursor: encodeCursor(next.cursor),
        events: [
          {
            eventId: `${key}:${cursor.since}:${next.cursor.count}`,
            timestamp: fetched.toISOString(),
            data: {
              id,
              name: quote.name,
              direction,
              threshold,
              price,
              currency: market.currency,
              changePercent: percent(changeRatio(quote)),
              marketStatus: marketPhase(market, at, holidays).label,
              quoteTime: isoInZone(quote.time, market.timeZone),
              observedAt: isoInZone(fetched.getTime(), market.timeZone),
              alreadyReached: cursor.held === null,
            },
          },
        ],
      }
    },
  })
  return events
}
