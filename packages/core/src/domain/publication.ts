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

const DAY_MS = 86_400_000

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

export function isTaiwanTradingDate(date: string, holidays?: HolidayCalendar): boolean {
  const weekday = weekdayOf(date)
  return weekday !== 0 && weekday !== 6 && !holidays?.has(date)
}

/** The trading day before `date` (`YYYY-MM-DD`). */
export function previousTaiwanTradingDate(date: string, holidays?: HolidayCalendar): string {
  let day = shift(date, -1)
  while (!isTaiwanTradingDate(day, holidays)) day = shift(day, -1)
  return day
}

/** The trading day after `date` (`YYYY-MM-DD`). */
export function nextTaiwanTradingDate(date: string, holidays?: HolidayCalendar): string {
  let day = shift(date, 1)
  while (!isTaiwanTradingDate(day, holidays)) day = shift(day, 1)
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
