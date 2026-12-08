/**
 * Setting a US extended-hours trade (Nasdaq) against a regular quote (Yahoo): which close it
 * follows, and its change from that close (ADR 0016).
 */
import { MARKETS, regularSessions, zonedClock } from '../domain/market'
import type { ExtendedQuote, ExtendedTrade, Quote } from '../domain/quote'
import { nyseHolidays } from '../domain/us-holidays'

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
 * The extended trade as shown beside `quote`: its change against the quote's own price, the
 * regular close. `null` when there is no trade, no price, or the quote is not the close the trade
 * follows (a change against an older close would span days).
 */
export function extendedQuoteOf(
  quote: Pick<Quote, 'price' | 'time'>,
  trade: ExtendedTrade | undefined,
): ExtendedQuote | null {
  if (!trade || quote.price === null || !followsRegularClose(quote, trade.time)) return null
  return { ...trade, change: trade.price - quote.price }
}
