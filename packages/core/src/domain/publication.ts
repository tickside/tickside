import { isWeekend, shiftDate } from './dates'
import { zonedClock, type HolidayCalendar } from './market'

/**
 * When Yahoo's per-stock post-close datasets (data/sources/yahoo/chips.ts) are reliably out, in
 * Taipei minutes after midnight. Deliberately later than observed, so a slow publication is
 * reported as "not yet published" rather than "stale". Measured times are in
 * docs/research/data-sources.md §11 (few observations: keep the margin until more days are seen).
 */
export const PUBLISHED_BY = {
  /** 三大法人: first seen 16:41–16:50, steady from 17:00 (2026-12-07, 12-09). */
  institutional: 17 * 60 + 30,
  /** 融資融券、借券: 21:15 for 2330, 21:45 for 0050 (2026-12-09, one day). */
  margin: 22 * 60 + 30,
  /** 主力進出: 17:25 for 0050, 17:30 for 2330 (2026-12-09, one day; data-sources §12). */
  brokers: 18 * 60,
  /**
   * TAIFEX: institutional open interest in futures, and TXO put/call ratios. 14:40–14:45
   * (2026-12-07, 12-09; chips-frontier §3.1).
   */
  futuresPositions: 15 * 60 + 15,
  putCall: 15 * 60 + 15,
  /** 大盤三大法人: 15:00–15:05 (2026-12-09), there at 15:11 (12-07); data-sources §4.1, §12. */
  marketInstitutional: 15 * 60 + 30,
  /** 注意、處置 announcements (data-sources §14): TWSE 17:41–17:46, TPEx 17:46–17:51 (2026-12-10, one day). */
  notices: 18 * 60 + 30,
  /** Whole-market closes (data-sources §19): TWSE by 14:47 (2026-12-08, one day); TPEx unmeasured. */
  marketDays: 15 * 60,
  /**
   * The same report's volume and turnover, final: they take in block trades, which end at 17:00,
   * and foreign-currency trades at the 15:30 rate (the report's own notes; not measured).
   */
  marketDaysFinal: 17 * 60 + 30,
} as const

export type PostCloseDataset = keyof typeof PUBLISHED_BY

interface Schedule {
  /**
   * Taipei minutes before which the day's data is not worth asking for: a little earlier than it
   * was ever seen, so that a day out sooner is only shown this much later. Never measured: when
   * the market it describes closes, as it cannot be out before.
   */
  from: number
  /** While a day is missing and not yet expected, or may still be corrected: how often to ask. */
  every: number
}
const MINUTE_MS = 60_000
const HALF_HOUR = 30 * MINUTE_MS
const STOCK_CLOSE = 13 * 60 + 30
const DERIVATIVES_CLOSE = 13 * 60 + 45

/** Same observations as {@link PUBLISHED_BY}, which says by when the measured ones are out. */
const SCHEDULES = {
  institutional: { from: 16 * 60 + 30, every: HALF_HOUR },
  margin: { from: 20 * 60 + 30, every: HALF_HOUR },
  brokers: { from: 17 * 60, every: HALF_HOUR },
  futuresPositions: { from: 14 * 60 + 30, every: HALF_HOUR },
  putCall: { from: 14 * 60 + 30, every: HALF_HOUR },
  marketInstitutional: { from: 14 * 60 + 50, every: HALF_HOUR },
  // Never measured.
  optionsPositions: { from: DERIVATIVES_CLOSE, every: HALF_HOUR },
  /** Some 600 KB each time. */
  optionsStructure: { from: DERIVATIVES_CLOSE, every: 2 * HALF_HOUR },
  /**
   * Institutional trading and foreign ownership of a whole exchange by stock: 80–190 KB. Not
   * measured themselves; the first is what Yahoo's `institutional` is made from.
   */
  marketInstitutionalByStock: { from: 15 * 60, every: HALF_HOUR },
  marketOwnership: { from: STOCK_CLOSE, every: 2 * HALF_HOUR },
  /**
   * Margin and day trades of a whole exchange by stock: 50–130 KB. Not measured themselves; Yahoo,
   * which makes its `margin` from the first, had it from 21:15.
   */
  marketMargin: { from: STOCK_CLOSE, every: HALF_HOUR },
  marketDayTrades: { from: STOCK_CLOSE, every: 2 * HALF_HOUR },
  /** Yahoo's rankings by what institutions bought: seen in a session only, with the day before. */
  institutionalRanking: { from: STOCK_CLOSE, every: HALF_HOUR },
  /** P/E, yield and P/B of a whole exchange: 110–150 KB. */
  valuation: { from: STOCK_CLOSE, every: 2 * HALF_HOUR },
} as const satisfies Record<string, Schedule>

/** The datasets with one answer a trading day that `postCloseDue` knows when to ask for. */
export type DailyDataset = keyof typeof SCHEDULES

export function isTaiwanTradingDate(date: string, holidays?: HolidayCalendar): boolean {
  return !isWeekend(date) && !holidays?.has(date)
}

/** The trading day before `date` (`YYYY-MM-DD`). */
export function previousTaiwanTradingDate(date: string, holidays?: HolidayCalendar): string {
  let day = shiftDate(date, -1)
  while (!isTaiwanTradingDate(day, holidays)) day = shiftDate(day, -1)
  return day
}

/** The trading day after `date` (`YYYY-MM-DD`). */
export function nextTaiwanTradingDate(date: string, holidays?: HolidayCalendar): string {
  let day = shiftDate(date, 1)
  while (!isTaiwanTradingDate(day, holidays)) day = shiftDate(day, 1)
  return day
}

/** The latest trading day whose `dataset` should be out by `now`. */
export function latestDue(
  dataset: PostCloseDataset,
  now: Date,
  holidays?: HolidayCalendar,
): string {
  const { date: today, minutes } = zonedClock(now, 'Asia/Taipei')
  return isTaiwanTradingDate(today, holidays) && minutes >= PUBLISHED_BY[dataset]
    ? today
    : previousTaiwanTradingDate(today, holidays)
}

/** Whether `dataset` of trading day `date` was reliably out at `at` (epoch ms). */
export const isOutBy = (dataset: PostCloseDataset, date: string, at: number) =>
  at >= Date.parse(`${date}T00:00:00+08:00`) + PUBLISHED_BY[dataset] * MINUTE_MS

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

export interface PublicationStatus {
  /** The latest trading day the source has data for. */
  latest: string
  /** The latest trading day whose data should be out by now. */
  expected: string
  /** `false` when the source lags behind `expected`. */
  upToDate: boolean
  /** Today's data, when it is still to come today: the date and the Taipei time it is due by. */
  pending: { date: string; dueBy: string } | null
}

/** Whether a source's `latest` day is as recent as the publication schedule says it should be. */
export function publicationStatus(
  dataset: PostCloseDataset,
  latest: string,
  now: Date,
  holidays?: HolidayCalendar,
): PublicationStatus {
  const { date: today, minutes } = zonedClock(now, 'Asia/Taipei')
  const tradingToday = isTaiwanTradingDate(today, holidays)
  const dueBy = PUBLISHED_BY[dataset]
  const expected = latestDue(dataset, now, holidays)
  const pending =
    tradingToday && minutes < dueBy && latest < today ? { date: today, dueBy: clock(dueBy) } : null
  return { latest, expected, upToDate: latest >= expected, pending }
}

/** While a new day may come out any minute. */
const EXPECTING_MS = 5 * MINUTE_MS
/**
 * A day is final once asked for after 06:00 of the next. Corrections were seen in the evening: the
 * market's 投信 at 19:10–19:45, Yahoo's foreign holding at 23:25–23:30 (2026-12-09, one day). For
 * the others it was never measured, so every dataset waits out the night.
 */
const FINAL_AFTER_MS = 30 * 60 * MINUTE_MS

/** Whether what a source gave at `at` (epoch ms) of trading day `date` is not corrected any more. */
export const isFinalAnswer = (date: string, at: number) =>
  at >= Date.parse(`${date}T00:00:00+08:00`) + FINAL_AFTER_MS

const publishedBy: Partial<Record<string, number>> = PUBLISHED_BY

export interface PostCloseAnswer {
  /** The latest trading day it has. */
  latest: string
  /** When the source gave it (epoch ms). */
  at: number
  /** When the source was last asked, whatever it answered (epoch ms). */
  asked: number
}

/**
 * Whether to ask the source again for a dataset last answered with `known`: not while the latest
 * day that can be out is there and final; otherwise at a pace that follows how likely news is.
 */
export function postCloseDue(
  dataset: DailyDataset,
  known: PostCloseAnswer,
  now: Date,
  holidays?: HolidayCalendar,
): boolean {
  const { date: today, minutes } = zonedClock(now, 'Asia/Taipei')
  const { from, every } = SCHEDULES[dataset]
  const outToday = isTaiwanTradingDate(today, holidays) && minutes >= from
  const possible = outToday ? today : previousTaiwanTradingDate(today, holidays)
  const waited = now.getTime() - known.asked
  if (known.latest < possible) {
    const expecting = outToday && minutes < (publishedBy[dataset] ?? 0)
    return waited >= (expecting ? EXPECTING_MS : every)
  }
  return !isFinalAnswer(known.latest, known.at) && waited >= every
}
