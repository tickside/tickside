import {
  fetchTpexInstitutionalSpan,
  fetchTpexInstitutionalTotals,
  TPEX_INSTITUTIONAL_FROM,
} from '../data/sources/tpex/institutional-totals'
import {
  fetchTwseInstitutionalSpan,
  fetchTwseInstitutionalTotals,
  TWSE_INSTITUTIONAL_FROM,
} from '../data/sources/twse/institutional-totals'
import type { InstitutionalSpan, InstitutionalTotals } from '../domain/chips'
import { taipeiDate, type HolidayCalendar } from '../domain/market'
import { previousTaiwanTradingDate } from '../domain/publication'
import {
  lastTradingDay,
  periodAnchors,
  periodBounds,
  type ReportPeriod,
} from '../domain/report-periods'

/** `twse` for 上市, `tpex` for 上櫃. */
export type ListingMarket = 'twse' | 'tpex'

const SOURCES = {
  twse: {
    day: fetchTwseInstitutionalTotals,
    span: fetchTwseInstitutionalSpan,
    from: TWSE_INSTITUTIONAL_FROM,
  },
  tpex: {
    day: fetchTpexInstitutionalTotals,
    span: fetchTpexInstitutionalSpan,
    from: TPEX_INSTITUTIONAL_FROM,
  },
} as const

/** First day each exchange's report has every group. */
export function institutionalHistoryStart(market: ListingMarket): string {
  return SOURCES[market].from
}

/**
 * The latest institutional totals the exchange has, or the previous trading day's when the latest
 * comes back empty. Without a date TWSE answers with its latest published day (verified,
 * data-sources §BFI82U); whether TPEx does the same before the day's figures are out is not
 * verified, so this guards against an empty answer during the session. `null` only when neither
 * has any.
 */
export async function fetchLatestInstitutionalTotals(
  market: ListingMarket,
  {
    now = new Date(),
    holidays,
    signal,
  }: { now?: Date; holidays?: HolidayCalendar; signal?: AbortSignal } = {},
): Promise<InstitutionalTotals | null> {
  const fetchDay = SOURCES[market].day
  const latest = await fetchDay(undefined, signal)
  if (latest) return latest
  return fetchDay(previousTaiwanTradingDate(taipeiDate(now), holidays), signal)
}

/** One report: a trading day's, or the week's or month's that `anchor` names. */
export type InstitutionalReport = InstitutionalTotals | InstitutionalSpan

/**
 * The report for one period anchor (`report-periods.ts`). `null` when the exchange has nothing
 * for that period: a holiday, a period starting before {@link institutionalHistoryStart}, a day
 * not yet published, or a week or month the exchange answered with another one's figures.
 *
 * Usually one request. A week that has ended but came back empty is asked again for each later
 * weekday: the anchor may be a closed day the calendar does not know (TWSE publishes holidays
 * only from 2021, and typhoon closures not ahead of time), and TWSE answers a week only for its
 * first trading day (data-sources §BFI82U). Whether a report can be cached for good:
 * {@link isFinalReport}.
 */
export async function fetchInstitutionalReport(
  market: ListingMarket,
  period: ReportPeriod,
  anchor: string,
  signal?: AbortSignal,
  now: Date = new Date(),
): Promise<InstitutionalReport | null> {
  const source = SOURCES[market]
  if (period === 'd') return source.day(anchor, signal)
  const report = await source.span(period, anchor, signal)
  const { to } = periodBounds(period, anchor)
  if (report || period !== 'w' || to >= taipeiDate(now)) return report
  for (let day = nextDay(anchor); day < to && isWeekday(day); day = nextDay(day)) {
    const retried = await source.span(period, day, signal)
    if (retried) return retried
  }
  return null
}

const nextDay = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
const isWeekday = (date: string) => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return day >= 1 && day <= 5
}

export interface InstitutionalHistoryPage {
  /** Newest first; an anchor the exchange had nothing for (a holiday) is left out. */
  reports: InstitutionalReport[]
  /** The anchor to pass as `latest` for the next older page; `null` at the source's start. */
  next: string | null
}

/**
 * `count` periods of institutional totals going back from `latest` (default: today), newest
 * first, one request each and in order, so the exchange's rate limit sets the pace (TWSE and
 * TPEx: four requests per ten seconds). Page further back by passing `next` as `latest`.
 */
export async function fetchInstitutionalHistory(
  market: ListingMarket,
  period: ReportPeriod,
  {
    latest,
    count,
    now = new Date(),
    holidays,
    signal,
  }: {
    latest?: string
    count: number
    now?: Date
    holidays?: HolidayCalendar
    signal?: AbortSignal
  },
): Promise<InstitutionalHistoryPage> {
  const earliest = institutionalHistoryStart(market)
  // One extra anchor tells whether there is an older page.
  const anchors = periodAnchors(period, latest ?? taipeiDate(now), count + 1, {
    earliest,
    holidays,
  })
  const reports: InstitutionalReport[] = []
  for (const anchor of anchors.slice(0, count)) {
    const report = await fetchInstitutionalReport(market, period, anchor, signal, now)
    if (report) reports.push(report)
  }
  return { reports, next: anchors[count] ?? null }
}

/**
 * [推論] How long after a week or month ends TWSE may still be recomputing it; seen lagging by
 * hours (data-sources §BFI82U), so a week is ample.
 */
export const SETTLE_DAYS = 7

const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/**
 * Whether the period `anchor` names ended over {@link SETTLE_DAYS} days ago: whatever the exchange
 * answers for it now, including nothing, it will keep answering.
 */
export function isSettledPeriod(period: ReportPeriod, anchor: string, now: Date = new Date()) {
  return shiftDate(periodBounds(period, anchor).to, SETTLE_DAYS) < taipeiDate(now)
}

/**
 * Whether `report` will not change any more, so it may be cached for good: a day before today,
 * or a week or month that has ended and whose figures reach its last trading day. TWSE recomputes
 * weeks and months after the daily report (data-sources §BFI82U), so a period read just after it
 * ended may still lack its last days. A settled period ({@link isSettledPeriod}) is final either
 * way, so one ending on a holiday the calendar does not know is not fetched forever.
 */
export function isFinalReport(
  report: InstitutionalReport,
  { now = new Date(), holidays }: { now?: Date; holidays?: HolidayCalendar } = {},
): boolean {
  const today = taipeiDate(now)
  if ('date' in report) return report.date < today
  if (periodBounds(report.period, report.from).to >= today) return false
  return (
    report.to >= lastTradingDay(report.period, report.from, holidays) ||
    isSettledPeriod(report.period, report.from, now)
  )
}
