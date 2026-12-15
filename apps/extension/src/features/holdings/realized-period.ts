import type { DateRange } from '@tickside/core/compute/positions'

import { shortDate } from './holdings-view'

/**
 * The 已實現 page's period (ADR 0020「介面」), as a broker's 已實現損益 asks for one: a calendar
 * year (what the tax return and the NHI premium go by), everything, or a range of the user's own.
 */
export type RealizedPeriod =
  | { kind: 'year'; year: string }
  | { kind: 'all' }
  | { kind: 'custom'; from: string; to: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const YEAR = /^\d{4}$/

/** A real calendar day as `YYYY-MM-DD` (not `2026-02-30`). */
export function isDate(text: string): boolean {
  if (!DATE.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

/**
 * The period as kept in the UI state (per device): `null` is this year, whatever year it is when
 * the page opens again; `all`; `y:2025`; `c:2026-01-01:2026-06-30`. Anything else is this year.
 */
export function parsePeriod(stored: string | null, today: string): RealizedPeriod {
  const thisYear: RealizedPeriod = { kind: 'year', year: today.slice(0, 4) }
  if (stored === null) return thisYear
  if (stored === 'all') return { kind: 'all' }
  if (stored.startsWith('y:') && YEAR.test(stored.slice(2))) {
    return { kind: 'year', year: stored.slice(2) }
  }
  const [tag, from, to] = stored.split(':')
  if (tag === 'c' && from && to && isDate(from) && isDate(to)) return { kind: 'custom', from, to }
  return thisYear
}

export function storePeriod(period: RealizedPeriod, today: string): string | null {
  if (period.kind === 'all') return 'all'
  if (period.kind === 'custom') return `c:${period.from}:${period.to}`
  return period.year === today.slice(0, 4) ? null : `y:${period.year}`
}

/** The period's own bounds, both included: a year is the whole calendar year. */
function bounds(period: RealizedPeriod): DateRange {
  if (period.kind === 'all') return {}
  if (period.kind === 'custom') return { from: period.from, to: period.to }
  return { from: `${period.year}-01-01`, to: `${period.year}-12-31` }
}

const earlier = (a: string, b: string) => (a < b ? a : b)

/**
 * What the page sums, both ends included: the period up to `today` at most. A dividend paid after
 * today is not realized yet (a December ex date paid in January): it is the 待發放 line's
 * ({@link upcomingRange}), never in the sums. A past year is its whole calendar year, the same as
 * its 年度 row on a holding page.
 */
export function periodRange(period: RealizedPeriod, today: string): DateRange {
  const { from, to } = bounds(period)
  return { from, to: to === undefined ? today : earlier(to, today) }
}

/** The day after `date` (`YYYY-MM-DD`). */
function dayAfter(date: string): string {
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

/**
 * The part of the period after `today`; `null` when the period ends by today. What falls in it is
 * only dividends already gone ex whose pay date is after today: the ledger has no dividend before
 * its ex date, no trade after today, and a dividend without a pay date counts on its ex date.
 */
export function upcomingRange(period: RealizedPeriod, today: string): DateRange | null {
  const { from, to } = bounds(period)
  if (to !== undefined && to <= today) return null
  const tomorrow = dayAfter(today)
  return { from: from !== undefined && from > tomorrow ? from : tomorrow, to }
}

/** Why a custom range cannot be summed, if it cannot. */
export function periodProblem(period: RealizedPeriod): string | null {
  return period.kind === 'custom' && period.from > period.to ? '開始日晚於結束日' : null
}

/**
 * Where a switch to 自訂 starts: the period on screen, so the dates begin where the user was (a
 * year up to today at most; everything from the first trade).
 */
export function customFrom(
  period: RealizedPeriod,
  today: string,
  firstTrade: string | undefined,
): RealizedPeriod {
  if (period.kind === 'custom') return period
  if (period.kind === 'all') {
    return { kind: 'custom', from: firstTrade ?? `${today.slice(0, 4)}-01-01`, to: today }
  }
  const end = `${period.year}-12-31`
  return { kind: 'custom', from: `${period.year}-01-01`, to: end < today ? end : today }
}

/** The period in words, for the empty state and the hovers: `2026 年`, `全部`, `2025/3/1–6/30`. */
export function periodLabel(period: RealizedPeriod, today: string): string {
  if (period.kind === 'all') return '全部期間'
  if (period.kind === 'year') return `${period.year} 年`
  // Within one year the year is written once, on the start (and not at all for this year's);
  // across years on both ends.
  if (period.from.slice(0, 4) === period.to.slice(0, 4)) {
    return `${shortDate(period.from, today)}–${shortDate(period.to, period.to)}`
  }
  return `${shortDate(period.from, '')}–${shortDate(period.to, '')}`
}
