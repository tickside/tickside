import { useQueries } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { Flow } from '@tickside/core/domain/chips'
import { taipeiDate, type HolidayCalendar } from '@tickside/core/domain/market'
import {
  periodAnchors,
  periodBounds,
  type ReportPeriod,
} from '@tickside/core/domain/report-periods'
import {
  fetchInstitutionalReport,
  institutionalHistoryStart,
  isFinalReport,
  isSettledPeriod,
  type InstitutionalReport,
  type ListingMarket,
} from '@tickside/core/services/institutional-totals'
import { loadReport, saveReport } from '@/platform/user-data/institutional-reports-storage'

/**
 * Paged history of the whole-market institutional totals (TWSE, TPEx) by day, week or month for
 * the chips tab (vision.md「資料的深度」): a first page by default, older pages on request, back
 * to the exchange's first report. One query per period, so rows fill in as each rate-limited
 * request returns (four per ten seconds per exchange) instead of after the whole page. Final
 * reports (core's `isFinalReport`) are saved to `institutional-reports-storage` and read from it
 * next time; the current period and a period whose sum is not complete yet are fetched again like
 * the other post-close data. An empty answer is never saved, and is asked again until core calls
 * its period settled (a holiday, a week closed for Lunar New Year): then it stops.
 */

export type { ReportPeriod }

const POST_CLOSE_STALE_MS = 30 * 60_000

/** Periods per page: about 20 s, 20 s and 30 s on a cold cache at four requests per 10 s. */
export const HISTORY_PAGE: Record<ReportPeriod, number> = { d: 10, w: 8, m: 12 }

/** Requests per 10 s each exchange allows (`twseLimiter`, `tpexLimiter`). */
export const REQUESTS_PER_10S = 4

/**
 * Whether the period `anchor` names ended before `today` (its last calendar day: the day, the
 * week's Sunday, the month's last day), so a stored report may exist for it. Not core's
 * `isSettledPeriod`, which waits a further week. Whether a fetched
 * report is stored is core's `isFinalReport`, which also checks the figures reach the period's
 * last trading day.
 */
export function hasEnded(period: ReportPeriod, anchor: string, today: string): boolean {
  return periodBounds(period, anchor).to < today
}

/** Midday in Taipei of `day`, for core functions that take a `now`. */
const noonOf = (day: string) => new Date(`${day}T12:00:00+08:00`)

/**
 * Whether a query's answer for the period `anchor` names will not change any more: a report core
 * calls final, or no report for a period core calls settled (ended over a week ago). `undefined`
 * (nothing yet) is never final.
 */
export function isUnchanging(
  data: InstitutionalReport | null | undefined,
  period: ReportPeriod,
  anchor: string,
  today: string,
  holidays?: HolidayCalendar,
): boolean {
  if (data === undefined) return false
  if (data === null) return isSettledPeriod(period, anchor, noonOf(today))
  return isFinalReport(data, { holidays, now: noonOf(today) })
}

/** Whether `today` falls in the period `anchor` names (本週, 本月). */
export function isCurrentPeriod(period: ReportPeriod, anchor: string, today: string): boolean {
  const { from, to } = periodBounds(period, anchor)
  return from <= today && today <= to
}

const shiftDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`

/**
 * How a period reads in the first column: `12/4`; a week as its Monday to Friday, `11/30–12/4`
 * (the month repeats only when it changes: `12/7–11`), whichever weekday its first trading day
 * is; `11月`; the current week or month, `本週`, `本月`. Years are shown by {@link yearBreaks}.
 */
export function periodLabel(period: ReportPeriod, anchor: string, today: string): string {
  if (period !== 'd' && isCurrentPeriod(period, anchor, today)) {
    return period === 'w' ? '本週' : '本月'
  }
  if (period === 'd') return md(anchor)
  if (period === 'm') return `${Number(anchor.slice(5, 7))}月`
  const monday = periodBounds('w', anchor).from
  const friday = shiftDays(monday, 4)
  const end =
    friday.slice(5, 7) === monday.slice(5, 7) ? String(Number(friday.slice(8, 10))) : md(friday)
  return `${md(monday)}–${end}`
}

/**
 * The anchors (newest first) before which a year heading goes: the first anchor of each year
 * other than `currentYear`'s. A long history then reads 2026 rows, `2025`, 2025 rows… without a
 * year in every label.
 */
export function yearBreaks(anchors: readonly string[], currentYear: string): Map<string, string> {
  const breaks = new Map<string, string>()
  let year = currentYear
  for (const anchor of anchors) {
    const y = anchor.slice(0, 4)
    if (y !== year) breaks.set(anchor, y)
    year = y
  }
  return breaks
}

const DETAIL = [
  { key: 'foreign', label: '外資', indent: false },
  { key: 'foreignDealer', label: '外資自營商', indent: false },
  { key: 'trust', label: '投信', indent: false },
  { key: 'dealer', label: '自營商', indent: false },
  { key: 'dealerSelf', label: '自行買賣', indent: true },
  { key: 'dealerHedge', label: '避險', indent: true },
  { key: 'total', label: '合計', indent: false },
] as const

export interface ReportDetail {
  /** Every row a report can have, in the exchange's order; `flow` is `null` where it lacks one. */
  rows: { key: (typeof DETAIL)[number]['key']; label: string; indent: boolean; flow: Flow | null }[]
  /** What an older report does not split out, for the note under the rows. */
  missing: string[]
  /** The days a week's or month's sum covers, as the exchange states them. */
  span: { from: string; to: string } | null
}

/**
 * A report opened in full. Older reports have no 自營商 split (before about 2014-12) or no
 * 外資自營商 row (before about 2017-12): those rows stay, shown as missing, never as zero.
 */
export function reportDetail(report: InstitutionalReport): ReportDetail {
  const missing: string[] = []
  if (!report.dealerSelf || !report.dealerHedge) missing.push('自營商的自行買賣與避險')
  if (!report.foreignDealer) missing.push('外資自營商')
  return {
    rows: DETAIL.map((d) => ({ ...d, flow: report[d.key] })),
    missing,
    span: 'from' in report ? { from: report.from, to: report.to } : null,
  }
}

type ReportQuery = { state: { data?: InstitutionalReport | null; dataUpdatedAt: number } }

/**
 * One period's query: a final report comes from storage when it is there; a fetched report is
 * saved once final; staleness and polling stop once the answer cannot change ({@link
 * isUnchanging}). Exported for tests.
 */
export function reportQueryOptions({
  market,
  period,
  anchor,
  today,
  holidays,
}: {
  market: ListingMarket
  period: ReportPeriod
  anchor: string
  today: string
  holidays?: HolidayCalendar
}) {
  // What was read while the period still ran may have been corrected since, however long ago the
  // period ended by now: a panel left open overnight still holds the afternoon's figures.
  const unchanging = ({ state }: ReportQuery) =>
    (state.data === null || hasEnded(period, anchor, taipeiDate(new Date(state.dataUpdatedAt)))) &&
    isUnchanging(state.data, period, anchor, today, holidays)
  return {
    queryKey: reportKey(market, period, anchor),
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<InstitutionalReport | null> => {
      if (hasEnded(period, anchor, today)) {
        const stored = await loadReport(market, period, anchor)
        if (stored !== undefined) return stored
      }
      const report = await fetchInstitutionalReport(market, period, anchor, signal)
      // Kept for good only once final (a week or month read just after it ended may still lack
      // its last days). An empty answer is never kept: it may be a report not yet out.
      if (report && isFinalReport(report, { holidays, now: noonOf(today) })) {
        await saveReport(market, period, anchor, report)
      }
      return report
    },
    staleTime: (query: ReportQuery) => (unchanging(query) ? Infinity : POST_CLOSE_STALE_MS),
    refetchInterval: (query: ReportQuery): number | false =>
      unchanging(query) ? false : POST_CLOSE_STALE_MS,
    gcTime: 30 * 60_000,
  }
}

export const reportKey = (market: ListingMarket, period: ReportPeriod, anchor: string) =>
  ['institutional-report', market, period, anchor] as const

export interface HistoryRow {
  anchor: string
  label: string
  /** Year heading to show above this row, if it starts a year. */
  yearBreak: string | null
  /**
   * `empty`: the exchange has no report: a holiday, or (the current period) the day's figures or
   * the week's or month's sum are not out yet. Only a settled empty period is stored.
   */
  state: 'pending' | 'ready' | 'empty' | 'error'
  report: InstitutionalReport | null
  current: boolean
  /** The last day a week's or month's sum covers (`to`); `null` for a day or no report. */
  coverageTo: string | null
}

export interface InstitutionalHistory {
  rows: HistoryRow[]
  /** Rows still waiting for their request. */
  pending: number
  failed: number
  /** The page reaches the exchange's first report; nothing older to load. */
  atStart: boolean
  start: string
}

/**
 * `count` periods back from `latest` (for days, the latest published day; for weeks and months,
 * today). Nothing is fetched while `latest` is `null`.
 */
export function useInstitutionalHistory(options: {
  market: MaybeRefOrGetter<ListingMarket>
  period: MaybeRefOrGetter<ReportPeriod>
  count: MaybeRefOrGetter<number>
  latest: MaybeRefOrGetter<string | null>
  today: MaybeRefOrGetter<string>
  holidays?: MaybeRefOrGetter<HolidayCalendar | undefined>
}) {
  const anchors = computed(() => {
    const latest = toValue(options.latest)
    if (!latest) return []
    const market = toValue(options.market)
    // One extra anchor says whether an older page exists.
    return periodAnchors(toValue(options.period), latest, toValue(options.count) + 1, {
      earliest: institutionalHistoryStart(market),
      holidays: toValue(options.holidays),
    })
  })
  const shown = computed(() => anchors.value.slice(0, toValue(options.count)))

  const results = useQueries({
    queries: computed(() => {
      const market = toValue(options.market)
      const period = toValue(options.period)
      const today = toValue(options.today)
      const holidays = toValue(options.holidays)
      return shown.value.map((anchor) =>
        reportQueryOptions({ market, period, anchor, today, holidays }),
      )
    }),
  })

  return computed<InstitutionalHistory>(() => {
    const period = toValue(options.period)
    const today = toValue(options.today)
    const market = toValue(options.market)
    const breaks = yearBreaks(shown.value, today.slice(0, 4))
    const rows = shown.value.map((anchor, i): HistoryRow => {
      const result = results.value[i]
      const report = result?.data ?? null
      const state =
        result?.data !== undefined
          ? report
            ? 'ready'
            : 'empty'
          : result?.isError
            ? 'error'
            : 'pending'
      return {
        anchor,
        label: periodLabel(period, anchor, today),
        yearBreak: breaks.get(anchor) ?? null,
        state,
        report,
        current: isCurrentPeriod(period, anchor, today),
        coverageTo: report && 'to' in report ? report.to : null,
      }
    })
    return {
      rows,
      pending: rows.filter((r) => r.state === 'pending').length,
      failed: rows.filter((r) => r.state === 'error').length,
      atStart: toValue(options.latest) !== null && anchors.value.length <= toValue(options.count),
      start: institutionalHistoryStart(market),
    }
  })
}
