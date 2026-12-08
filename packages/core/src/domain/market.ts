import { venueOf, type InstrumentId, type Venue } from './instrument'

/**
 * Per-venue trading facts. Everything that differs between Taiwan stocks, TAIEX futures and US
 * stocks is looked up here instead of being assumed elsewhere.
 *
 * Holidays are passed in as a {@link HolidayCalendar} (TWSE schedule for tse/otc/fut, NYSE rules
 * for us — see queries/calendars.ts). Without one, every weekday counts as a trading day.
 * Session times are the commonly published schedules.
 */
export interface TradingSession {
  name: string
  /** Minutes after local midnight. */
  open: number
  /** Minutes after local midnight; smaller than `open` when the session crosses midnight. */
  close: number
}

export interface Market {
  venue: Venue
  label: string
  timeZone: string
  currency: 'TWD' | 'USD'
  /** Unit of `Quote.volume` and order-book sizes for this venue. */
  volumeUnit: '張' | '口' | '股'
  sessions: readonly TradingSession[]
  /**
   * Extra polling time around sessions: pre-open auctions before, closing auctions and delayed
   * feeds (Yahoo US quotes lag 15 min) after.
   */
  quotePadding: { before: number; after: number }
}

const hm = (hours: number, minutes = 0) => hours * 60 + minutes

const TW_STOCK = {
  timeZone: 'Asia/Taipei',
  currency: 'TWD',
  volumeUnit: '張',
  sessions: [{ name: '盤中', open: hm(9), close: hm(13, 30) }],
  quotePadding: { before: 30, after: 5 },
} as const

export const MARKETS: Readonly<Record<Venue, Market>> = {
  tse: { venue: 'tse', label: '上市', ...TW_STOCK },
  otc: { venue: 'otc', label: '上櫃', ...TW_STOCK },
  fut: {
    venue: 'fut',
    label: '期貨',
    timeZone: 'Asia/Taipei',
    currency: 'TWD',
    volumeUnit: '口',
    sessions: [
      { name: '日盤', open: hm(8, 45), close: hm(13, 45) },
      { name: '夜盤', open: hm(15), close: hm(5) },
    ],
    quotePadding: { before: 15, after: 5 },
  },
  us: {
    venue: 'us',
    label: '美股',
    timeZone: 'America/New_York',
    currency: 'USD',
    volumeUnit: '股',
    sessions: [{ name: '盤中', open: hm(9, 30), close: hm(16) }],
    quotePadding: { before: 5, after: 20 },
  },
}

export function marketOf(id: InstrumentId): Market {
  return MARKETS[venueOf(id)]
}

export interface ZonedClock {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number
  /** Minutes after local midnight. */
  minutes: number
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string
}

const formatters = new Map<string, Intl.DateTimeFormat>()
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Wall-clock time in `timeZone`, DST-aware via Intl. */
export function zonedClock(at: Date, timeZone: string): ZonedClock {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    formatters.set(timeZone, formatter)
  }
  const parts: Record<string, string> = {}
  for (const { type, value } of formatter.formatToParts(at)) parts[type] = value
  return {
    weekday: WEEKDAYS.indexOf(parts.weekday ?? ''),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  }
}

const isWeekday = (day: number) => day >= 1 && day <= 5

/** Local dates (`YYYY-MM-DD`, in the market's time zone) on which the market does not trade. */
export type HolidayCalendar = ReadonlySet<string>

const NO_PADDING = { before: 0, after: 0 }

function previousDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

interface SessionHit {
  session: TradingSession
  /** Minutes since the session opened (may be negative inside the `before` padding). */
  elapsed: number
}

function locateSession(
  market: Market,
  at: Date,
  padding: { before: number; after: number },
  holidays?: HolidayCalendar,
): SessionHit | null {
  const { weekday, minutes, date } = zonedClock(at, market.timeZone)
  const isTradingDay = (daysAgo: number) =>
    isWeekday((weekday - daysAgo + 7) % 7) &&
    !holidays?.has(daysAgo === 0 ? date : previousDate(date))
  for (const session of market.sessions) {
    const start = session.open - padding.before
    const end =
      (session.close < session.open ? session.close + 1440 : session.close) + padding.after
    // daysAgo = 0: a session that opened today; 1: one that opened yesterday and runs past midnight.
    for (const daysAgo of [0, 1]) {
      const t = minutes + daysAgo * 1440
      if (t >= start && t < end && isTradingDay(daysAgo)) {
        return { session, elapsed: t - session.open }
      }
    }
  }
  return null
}

/**
 * The session `at` falls in, optionally widened by `padding` minutes. A session crossing midnight
 * belongs to the trading day it opened on, so Saturday 02:00 is still Friday's night session.
 */
export function activeSession(
  market: Market,
  at: Date,
  options: { padding?: { before: number; after: number }; holidays?: HolidayCalendar } = {},
): TradingSession | null {
  return locateSession(market, at, options.padding ?? NO_PADDING, options.holidays)?.session ?? null
}

const sessionLength = (session: TradingSession) =>
  (session.close < session.open ? session.close + 1440 : session.close) - session.open

/**
 * Start and end instants of the session containing `at` (e.g. a bar's timestamp), for drawing an
 * intraday chart on the session's real time scale. `null` outside every session.
 */
export function sessionBounds(market: Market, at: Date): { start: Date; end: Date } | null {
  const hit = locateSession(market, at, { before: 0, after: 1 })
  if (!hit) return null
  const minuteStart = Math.floor(at.getTime() / 60_000) * 60_000
  const start = minuteStart - hit.elapsed * 60_000
  return { start: new Date(start), end: new Date(start + sessionLength(hit.session) * 60_000) }
}

/** Whether quotes for this venue can still change, i.e. whether polling is worthwhile. */
export function isQuoteWindow(venue: Venue, at: Date, holidays?: HolidayCalendar): boolean {
  const market = MARKETS[venue]
  return activeSession(market, at, { padding: market.quotePadding, holidays }) !== null
}

/**
 * What a market is doing right now, as one short label: the session name while trading, `未開盤`
 * before the first session of a trading day, `休市` on a holiday or weekend, otherwise `收盤`.
 */
export interface MarketPhase {
  trading: boolean
  label: string
}

export function marketPhase(market: Market, at: Date, holidays?: HolidayCalendar): MarketPhase {
  const session = activeSession(market, at, { holidays })
  if (session) return { trading: true, label: session.name }
  const { weekday, minutes, date } = zonedClock(at, market.timeZone)
  if (!isWeekday(weekday) || holidays?.has(date)) return { trading: false, label: '休市' }
  const firstOpen = Math.min(...market.sessions.map((s) => s.open))
  return { trading: false, label: minutes < firstOpen ? '未開盤' : '收盤' }
}

/** Taipei calendar date as `YYYY-MM-DD`. */
export function taipeiDate(at: Date): string {
  return zonedClock(at, 'Asia/Taipei').date
}

/** Futures night session start, Taipei time: from here the next trading day has begun. */
const FUTURES_NIGHT_OPEN = 15 * 60
const FUTURES_NIGHT_CLOSE = 5 * 60

/**
 * The trading date `at` belongs to, as daily bars date it. A futures night session (15:00 to
 * 05:00) counts toward the next trading day (data-sources §2.1, verified 2026-12-07: the night
 * opens a new daily bar dated the next day); elsewhere it is the local calendar date. Holidays
 * are not skipped: a night before a holiday is dated on the holiday, which has no bar of its own.
 */
export function marketDate(venue: Venue, at: Date): string {
  const { date, minutes } = zonedClock(at, MARKETS[venue].timeZone)
  if (venue !== 'fut') return date
  if (minutes >= FUTURES_NIGHT_OPEN) return nextWeekday(date)
  if (minutes < FUTURES_NIGHT_CLOSE) {
    // After midnight: the session started the evening before.
    const start = new Date(`${date}T00:00:00Z`)
    start.setUTCDate(start.getUTCDate() - 1)
    return nextWeekday(start.toISOString().slice(0, 10))
  }
  return date
}

function nextWeekday(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  do day.setUTCDate(day.getUTCDate() + 1)
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6)
  return day.toISOString().slice(0, 10)
}

/**
 * The futures session the latest figures describe: the one in progress, else the one that ended
 * last (日盤 between its close and the night open on a trading day, otherwise 夜盤: the weekend
 * after Friday night, or a weekday holiday after the night on its eve). Session times come from
 * `MARKETS.fut`.
 *
 * Like {@link activeSession}, this assumes a night session runs on the eve of every holiday
 * ([推論] not checked against TAIFEX's calendar).
 */
export function latestFuturesSession(at: Date, holidays?: HolidayCalendar): TradingSession {
  const market = MARKETS.fut
  const session = activeSession(market, at, { holidays })
  if (session) return session
  const day = market.sessions.find((s) => !crossesMidnight(s))!
  const night = market.sessions.find(crossesMidnight)!
  const { weekday, minutes, date } = zonedClock(at, market.timeZone)
  const tradingDay = isWeekday(weekday) && !holidays?.has(date)
  return tradingDay && minutes >= day.close && minutes < night.open ? day : night
}

/**
 * The session about to open when `at` is inside its pre-open padding (`quotePadding.before`),
 * else `null`. Yahoo already resets per-session totals then (futures order flow, data-sources
 * §8.1), so figures fetched in this window belong to the coming session, not the last one.
 */
export function preOpenSession(
  market: Market,
  at: Date,
  holidays?: HolidayCalendar,
): TradingSession | null {
  const hit = locateSession(market, at, { before: market.quotePadding.before, after: 0 }, holidays)
  return hit && hit.elapsed < 0 ? hit.session : null
}

/** The night session is the one running past midnight. */
export const crossesMidnight = (session: TradingSession) => session.close < session.open
