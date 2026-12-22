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
  /**
   * `extended`: a session outside regular hours (US pre-market, post-market, overnight). Prices
   * move, but the day's change, bars and alerts are measured on the regular session. Absent =
   * `regular`.
   */
  kind?: 'regular' | 'extended'
  /**
   * Which calendar day must be a trading day for a session crossing midnight to run: the day it
   * opens (absent; 台指期夜盤 runs on a trading day's evening) or the `next` day (the US overnight
   * session from 21:00 ET belongs to the next day's trade date, so it runs Sunday evening, not
   * Friday's, and not on a holiday's eve).
   */
  runsFor?: 'next'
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
  /**
   * Whether the padding before a session is a pre-open call auction: quotes then carry trial
   * prices, not trades (MIS `pz`, data-sources §1.1), so nothing should be judged on them.
   */
  preOpenAuction: boolean
}

const hm = (hours: number, minutes = 0) => hours * 60 + minutes

const TW_STOCK = {
  timeZone: 'Asia/Taipei',
  currency: 'TWD',
  volumeUnit: '張',
  sessions: [{ name: '盤中', open: hm(9), close: hm(13, 30) }],
  // After: Yahoo can post the 13:30 closing auction late (2454 at 13:44 on 2026-12-10,
  // data-sources §1.3); polling stopped at 13:35 would keep the last continuous trade.
  quotePadding: { before: 30, after: 20 },
  preOpenAuction: true,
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
    preOpenAuction: true,
  },
  us: {
    venue: 'us',
    label: '美股',
    timeZone: 'America/New_York',
    currency: 'USD',
    volumeUnit: '股',
    // Overnight, pre- and post-market (us-extended-hours-frontier §2.1, Nasdaq and NYSE Arca,
    // 23/5 since 2026-12-06); 20:00–21:00 is a pause.
    sessions: [
      { name: '盤中', open: hm(9, 30), close: hm(16) },
      { name: '盤前', open: hm(4), close: hm(9, 30), kind: 'extended' },
      { name: '盤後', open: hm(16), close: hm(20), kind: 'extended' },
      { name: '夜間', open: hm(21), close: hm(4), kind: 'extended', runsFor: 'next' },
    ],
    // The padding before the open only covers Yahoo's 15-minute delay; no auction to read.
    quotePadding: { before: 5, after: 20 },
    preOpenAuction: false,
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

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const isRegular = (session: TradingSession) => session.kind !== 'extended'

/** The sessions that set a market's day: its change, bars and alerts (not pre / post-market). */
export function regularSessions(market: Market): TradingSession[] {
  return market.sessions.filter(isRegular)
}

/** Which sessions a lookup considers: regular hours only (the default), or extended ones too. */
interface SessionScope {
  extended?: boolean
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
  scope: SessionScope = {},
): SessionHit | null {
  const { weekday, minutes, date } = zonedClock(at, market.timeZone)
  // The calendar day `offset` days from today must trade (weekday, not a holiday).
  const trades = (offset: number) =>
    isWeekday((weekday + offset + 7) % 7) && !holidays?.has(shiftDate(date, offset))
  // Without padding first, so a padded neighbour (盤中 from 09:25) does not shadow the session
  // actually running (盤前 until 09:30).
  if (padding.before > 0 || padding.after > 0) {
    const exact = locateSession(market, at, NO_PADDING, holidays, scope)
    if (exact) return exact
  }
  for (const session of market.sessions) {
    if (!scope.extended && !isRegular(session)) continue
    const runsFor = session.runsFor === 'next' ? 1 : 0
    const start = session.open - padding.before
    const end =
      (session.close < session.open ? session.close + 1440 : session.close) + padding.after
    // daysAgo = 0: a session that opened today; 1: one that opened yesterday and runs past midnight.
    for (const daysAgo of [0, 1]) {
      const t = minutes + daysAgo * 1440
      if (t >= start && t < end && trades(runsFor - daysAgo)) {
        return { session, elapsed: t - session.open }
      }
    }
  }
  return null
}

/**
 * The session `at` falls in, optionally widened by `padding` minutes; regular sessions only unless
 * `extended`. A session crossing midnight runs when the day in its `runsFor` trades: Saturday
 * 02:00 is still Friday's 台指期 night session, while the US overnight session runs from Sunday
 * evening into Monday.
 */
export function activeSession(
  market: Market,
  at: Date,
  options: {
    padding?: { before: number; after: number }
    holidays?: HolidayCalendar
  } & SessionScope = {},
): TradingSession | null {
  return (
    locateSession(market, at, options.padding ?? NO_PADDING, options.holidays, options)?.session ??
    null
  )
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

/**
 * Whether quotes for this venue can still change, i.e. whether polling is worthwhile. Regular
 * hours only unless `extended`: a source that has no extended-hours prices (Yahoo Taiwan) gains
 * nothing from polling them.
 */
export function isQuoteWindow(
  venue: Venue,
  at: Date,
  holidays?: HolidayCalendar,
  scope: SessionScope = {},
): boolean {
  const market = MARKETS[venue]
  return activeSession(market, at, { padding: market.quotePadding, holidays, ...scope }) !== null
}

/**
 * What a market is doing right now, as one short label: the session name while trading, `未開盤`
 * before the first regular session of a trading day, `休市` on a holiday or weekend, otherwise
 * `收盤`. With `extended`, an extended session is named too (`盤前`, `盤後`, `夜間`; not
 * `trading`, since the day's change is the regular session's): only for a caller that shows an
 * extended-hours price, as a label over a frozen regular close would mislead (indices have no
 * extended hours at all).
 */
export interface MarketPhase {
  trading: boolean
  label: string
  /** In an extended session: prices still move though `trading` is false. */
  extended?: boolean
}

export function marketPhase(
  market: Market,
  at: Date,
  holidays?: HolidayCalendar,
  scope: SessionScope = {},
): MarketPhase {
  const session = activeSession(market, at, { holidays, ...scope })
  if (session && isRegular(session)) return { trading: true, label: session.name }
  if (session) return { trading: false, label: session.name, extended: true }
  const { weekday, minutes, date } = zonedClock(at, market.timeZone)
  if (!isWeekday(weekday) || holidays?.has(date)) return { trading: false, label: '休市' }
  const firstOpen = Math.min(...regularSessions(market).map((s) => s.open))
  return { trading: false, label: minutes < firstOpen ? '未開盤' : '收盤' }
}

/** Taipei calendar date as `YYYY-MM-DD`. */
export function taipeiDate(at: Date): string {
  return zonedClock(at, 'Asia/Taipei').date
}

/** Futures night session start, Taipei time: from here the next trading day has begun. */
const FUTURES_NIGHT_OPEN = 15 * 60
const FUTURES_NIGHT_CLOSE = 5 * 60

/** The US overnight session's open (21:00 New York): from here the next trading day has begun. */
const US_OVERNIGHT_OPEN = MARKETS.us.sessions.find((s) => s.runsFor === 'next')!.open

/**
 * The trading date `at` belongs to. A futures night session (15:00 to 05:00) counts toward the
 * next trading day, as daily bars date it (data-sources §2.1, verified 2026-12-07: the night
 * opens a new daily bar dated the next day). So does the US overnight session (21:00 to 04:00
 * New York, ADR 0016): Sunday evening is Monday's. Elsewhere it is the local calendar date.
 * Holidays are not skipped: a night before a holiday is dated on the holiday, which has no bar or
 * session of its own.
 */
export function marketDate(venue: Venue, at: Date): string {
  const { date, minutes } = zonedClock(at, MARKETS[venue].timeZone)
  if (venue === 'us') return minutes >= US_OVERNIGHT_OPEN ? nextWeekday(date) : date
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

const HOUR_MS = 3_600_000
/** Longer than any closure (Lunar New Year is about ten days). */
const LONGEST_CLOSURE_HOURS = 31 * 24

/**
 * The trading date of the regular session running at `at`, or of the last one that ran: what the
 * latest figures of an instrument that trades are of. Before the open it is the day before's.
 */
export function latestSessionDate(venue: Venue, at: Date, holidays?: HolidayCalendar): string {
  // Every session is longer than an hour, so an hourly step back cannot pass over one.
  for (let hours = 0; hours < LONGEST_CLOSURE_HOURS; hours++) {
    const then = new Date(at.getTime() - hours * HOUR_MS)
    if (activeSession(MARKETS[venue], then, { holidays })) return marketDate(venue, then)
  }
  return marketDate(venue, at)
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

/**
 * Whether `at` is in a market's pre-open call auction (08:30–09:00 for Taiwan stocks): quotes are
 * polled then, but their prices are trials, so alerts and samples wait for the open.
 */
export function inPreOpenAuction(market: Market, at: Date, holidays?: HolidayCalendar): boolean {
  return market.preOpenAuction && preOpenSession(market, at, holidays) !== null
}

/** The night session is the one running past midnight. */
export const crossesMidnight = (session: TradingSession) => session.close < session.open
