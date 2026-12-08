import type { InstrumentId } from '@tickside/core/domain/instrument'
import { MARKETS, taipeiDate, zonedClock } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'

import { formatChangeOf, formatPercent, formatPriceOf, trendClass } from './format'

// How a US extended-hours trade (`Quote.extended`, ADR 0016) reads beside the regular figures:
// the watchlist row's second line and the detail header's third line share these words.

const taipeiClock = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const taipeiDay = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
})

/** `M/D` of a `YYYY-MM-DD` date. */
const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`

export interface ExtendedView {
  /** 盤前, 盤後 or 夜間: the session the trade fell in. */
  session: string
  price: string
  /** Against the regular close the row shows (`quote.price`), not the previous close. */
  percent: string
  /** Trend colour class of the move from that close. */
  tone: string
  /** Trade time in Taipei: `18:58` today, `12/6 08:59` on an earlier day. */
  stamp: string
  /** Hover text with what the line leaves out: the change in points, the close, full time. */
  hint: string
}

/**
 * The extended trade of `quote` as shown, or `null` without one. Times are Taipei's, like every
 * other clock in the app (DESIGN.md 美股延長時段); the regular close is named by its New York
 * trading day, the day it describes.
 */
export function extendedView(id: InstrumentId, quote: Quote, now: Date): ExtendedView | null {
  const extended = quote.extended
  if (!extended || quote.price === null || quote.price === 0) return null
  const clock = taipeiClock.format(extended.time)
  const today = taipeiDate(new Date(extended.time)) === taipeiDate(now)
  const stamp = today ? clock : `${taipeiDay.format(extended.time)} ${clock}`
  const price = formatPriceOf(id, extended.price)
  const percent = formatPercent(extended.change / quote.price)
  const closeDay = shortDate(zonedClock(new Date(quote.time), MARKETS.us.timeZone).date)
  const points = formatChangeOf(id, extended.change, quote.price)
  return {
    session: extended.session,
    price,
    percent,
    tone: trendClass(extended.change),
    stamp,
    hint: `${extended.session} ${price}，較 ${closeDay} 收盤 ${points}（${percent}）\n${taipeiDay.format(extended.time)} ${clock} 成交（台北時間）`,
  }
}
