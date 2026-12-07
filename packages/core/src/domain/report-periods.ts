import type { HolidayCalendar } from './market'
import { isTaiwanTradingDate, previousTaiwanTradingDate } from './publication'

/** The span of an exchange report: a trading day, a Monday-to-Friday week, or a calendar month. */
export type ReportPeriod = 'd' | 'w' | 'm'

const DAY_MS = 86_400_000
const shiftDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

const mondayOf = (date: string) =>
  shiftDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))

/**
 * The calendar days of the period containing `date`: the day itself, Monday to Sunday, or the
 * 1st to the last of the month. A report whose own span falls outside these is for another
 * period.
 */
export function periodBounds(period: ReportPeriod, date: string): { from: string; to: string } {
  if (period === 'd') return { from: date, to: date }
  if (period === 'w') {
    const monday = mondayOf(date)
    return { from: monday, to: shiftDays(monday, 6) }
  }
  const [year, month] = [Number(date.slice(0, 4)), Number(date.slice(5, 7))]
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return {
    from: `${date.slice(0, 7)}-01`,
    to: `${date.slice(0, 7)}-${String(last).padStart(2, '0')}`,
  }
}

/** The first trading day of the week starting on `monday`, or `null` if the week is all holidays. */
function firstTradingDay(monday: string, holidays?: HolidayCalendar): string | null {
  for (let i = 0; i < 5; i++) {
    const day = shiftDays(monday, i)
    if (isTaiwanTradingDate(day, holidays)) return day
  }
  return null
}

/** The week anchor at or before the week starting on `monday`: its first trading day. */
function weekAnchorFrom(monday: string, holidays?: HolidayCalendar): string {
  for (let week = monday; ; week = shiftDays(week, -7)) {
    const first = firstTradingDay(week, holidays)
    if (first) return first
  }
}

/**
 * The anchor that names the period containing `date`: the trading day (or the one before), the
 * week's first trading day, or the month's 1st. TWSE answers a week only for its first trading
 * day (data-sources §BFI82U), so the week anchor needs the holiday calendar to be right.
 */
function anchorOf(period: ReportPeriod, date: string, holidays?: HolidayCalendar): string {
  if (period === 'm') return `${date.slice(0, 7)}-01`
  if (period === 'w') return weekAnchorFrom(mondayOf(date), holidays)
  return isTaiwanTradingDate(date, holidays) ? date : previousTaiwanTradingDate(date, holidays)
}

/** The anchor of the period before the one `anchor` names. Weeks with no trading are skipped. */
export function previousAnchor(
  period: ReportPeriod,
  anchor: string,
  holidays?: HolidayCalendar,
): string {
  if (period === 'd') return previousTaiwanTradingDate(anchor, holidays)
  if (period === 'w') return weekAnchorFrom(shiftDays(mondayOf(anchor), -7), holidays)
  const [year, month] = [Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7))]
  return month === 1 ? `${year - 1}-12-01` : `${year}-${String(month - 1).padStart(2, '0')}-01`
}

/**
 * `count` period anchors, newest first, starting with the period that contains `latest`.
 * Periods that begin before `earliest` are left out: the source has only part of them, and a
 * partial week or month would read as a whole one. Trading days skip weekends and `holidays`;
 * without a calendar a weekday holiday is listed and its report simply comes back empty.
 */
export function periodAnchors(
  period: ReportPeriod,
  latest: string,
  count: number,
  { earliest, holidays }: { earliest?: string; holidays?: HolidayCalendar } = {},
): string[] {
  const startsInRange = (anchor: string) =>
    earliest === undefined || periodBounds(period, anchor).from >= earliest
  const anchors: string[] = []
  for (
    let anchor = anchorOf(period, latest, holidays);
    anchors.length < count && startsInRange(anchor);
    anchor = previousAnchor(period, anchor, holidays)
  ) {
    anchors.push(anchor)
  }
  return anchors
}

/** Whether a report's own span belongs to the period that `anchor` names. */
export function spanWithin(
  period: 'w' | 'm',
  anchor: string,
  span: { from: string; to: string },
): boolean {
  const bounds = periodBounds(period, anchor)
  return span.from >= bounds.from && span.to <= bounds.to
}

/** The last trading day of the period containing `date` (the day before, if it closed). */
export function lastTradingDay(
  period: ReportPeriod,
  date: string,
  holidays?: HolidayCalendar,
): string {
  const { to } = periodBounds(period, date)
  return isTaiwanTradingDate(to, holidays) ? to : previousTaiwanTradingDate(to, holidays)
}
