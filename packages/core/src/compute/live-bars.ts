import { intradayBarLabel, periodKey, type Candle, type CandlePeriod } from '../domain/candle'
import { venueOf, type InstrumentId } from '../domain/instrument'
import { marketOf, regularSessions, zonedClock } from '../domain/market'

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

const INTRADAY_SECONDS: Record<Exclude<CandlePeriod, 'd' | 'w' | 'm'>, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '60m': 3600,
}

/**
 * Whether a series' last bar was still forming at `now`, which for bars kept a while is when they
 * were fetched. An intraday bar is unfinished until its close: Yahoo labels Taiwan bars by their
 * close and US bars by their start (`intradayBarLabel`, data-sources §2.1). A day's is until the
 * day's last regular session closes, also while nothing trades: a future's has the night session
 * before it, and is there all weekend. A longer one is unfinished while its last day is, or the
 * market is `trading` in the period it covers.
 */
export function isBarInProgress(
  id: InstrumentId,
  period: CandlePeriod,
  last: Pick<Candle, 'time'>,
  now: Date,
  trading: boolean,
): boolean {
  if (period !== 'd' && period !== 'w' && period !== 'm') {
    const length = INTRADAY_SECONDS[period]
    const close = intradayBarLabel(venueOf(id)) === 'end' ? last.time : last.time + length
    return close * 1000 > now.getTime()
  }
  const market = marketOf(id)
  const barDate = zonedClock(new Date(last.time * 1000), market.timeZone).date
  const { date: today, minutes } = zonedClock(now, market.timeZone)
  const closes = regularSessions(market).flatMap(({ open, close }) => (close > open ? [close] : []))
  const isDayOver = barDate < today || (barDate === today && minutes >= Math.max(...closes))
  if (!isDayOver) return true
  // Weekly bars carry the week's start (US) or its latest trading day (Taiwan): compare weeks.
  return period !== 'd' && trading && periodKey(barDate, period) >= periodKey(today, period)
}
