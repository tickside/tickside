import {
  inPreOpenAuction,
  isQuoteWindow,
  MARKETS,
  regularSessions,
  zonedClock,
  type HolidayCalendar,
} from '@tickside/core/domain/market'

/**
 * Which Taiwan stock session a post-close or once-a-day figure can describe at a given moment:
 * pure, so the refetch and labelling rules built on it are tested without a clock.
 */

const TW = MARKETS.tse
const CLOSE = Math.max(...regularSessions(TW).map((s) => s.close))

function shift(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()

const trades = (date: string, holidays?: HolidayCalendar) => {
  const day = weekdayOf(date)
  return day !== 0 && day !== 6 && !holidays?.has(date)
}

/**
 * The latest Taiwan stock session that had closed (13:30) at `at`, as a Taipei date: today after
 * the close of a trading day, else the trading day before. Without a holiday calendar every
 * weekday counts.
 */
export function lastClosedSession(at: Date, holidays?: HolidayCalendar): string {
  const { date, minutes } = zonedClock(at, TW.timeZone)
  let day = trades(date, holidays) && minutes >= CLOSE ? date : shift(date, -1)
  // Bounded: the longest closure (Lunar New Year) is about ten days.
  for (let i = 0; i < 31 && !trades(day, holidays); i++) day = shift(day, -1)
  return day
}

/** The instant a session's quotes stop moving: the close plus the quote padding (13:50). */
export function settledAt(date: string): number {
  const minutes = CLOSE + TW.quotePadding.after
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return Date.parse(`${date}T${hh}:${mm}:00+08:00`)
}

/**
 * Whether Taiwan stocks' traded figures can move at `at`: in the quote window but not the pre-open
 * call auction (08:30–09:00), when nothing trades and a figure is still the last session's.
 */
export function tradingFiguresLive(at: Date, holidays?: HolidayCalendar): boolean {
  return isQuoteWindow('tse', at, holidays) && !inPreOpenAuction(TW, at, holidays)
}

/** `12/14` from `2026-12-14`. */
export function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
}
