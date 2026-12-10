import type { Candle } from '../domain/candle'

/** The price and trade time a live quote carries (`Quote.price`, `Quote.time`). */
export interface LiveTrade {
  price: number | null
  /**
   * Epoch ms of the last trade (Yahoo); `0` when there is none. From the MIS fallback it is the
   * snapshot's time, so a stale price can land on the current minute: still the header's price.
   */
  time: number
}

/** A fetched bar, or one started from a live quote, whose volume is not known yet (`null`). */
export type LiveCandle = Omit<Candle, 'volume'> & { volume: number | null }

/** A session's span in epoch seconds, as intraday charts draw it. */
export interface SessionSpan {
  start: number
  end: number
}

/**
 * A trade at the session's close (13:30:00 for the closing auction) is still the session's: up to
 * this long after `end` it lands on the last bar.
 */
const CLOSE_GRACE_S = 60

/**
 * Minute bars brought up to a live quote between fetches, so the chart's last point is the price
 * shown beside it. `labelAt` is the end of its minute a bar is labelled by (`intradayBarLabel`):
 * with `end` a trade at 11:17:40 belongs to the bar labelled 11:18, with `start` to 11:17. Only
 * the price moves: the forming bar's close (and high / low), or a new bar whose volume is unknown
 * (`null`) when the trade is in a minute the bars lack; volumes wait for the next fetch, since a
 * quote's volume is a day total in another unit.
 *
 * The bars are returned untouched for a quote without a trade, older than the last bar (a lagging
 * fallback source), or outside `session`.
 */
export function withLiveQuote(
  bars: readonly LiveCandle[],
  quote: LiveTrade | undefined,
  session: SessionSpan,
  labelAt: 'start' | 'end',
): readonly LiveCandle[] {
  if (!quote || quote.price === null || quote.time <= 0) return bars
  const price = quote.price
  const at = quote.time / 1000
  if (at < session.start || at >= session.end + CLOSE_GRACE_S) return bars
  const minute = Math.floor(at / 60) * 60
  const label = Math.min(labelAt === 'end' ? minute + 60 : minute, session.end)
  const last = bars.at(-1)
  if (last && label < last.time) return bars
  if (last && label === last.time) {
    const forming = {
      ...last,
      close: price,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
    }
    return [...bars.slice(0, -1), forming]
  }
  return [
    ...bars,
    { time: label, open: price, high: price, low: price, close: price, volume: null },
  ]
}
