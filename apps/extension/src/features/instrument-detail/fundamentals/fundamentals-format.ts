import { fillProgress } from '@tickside/core/compute/dividends'
import type { HolidayCalendar } from '@tickside/core/domain/market'
import { isTaiwanTradingDate, nextTaiwanTradingDate } from '@tickside/core/domain/publication'
import type {
  CompanyEvent,
  DividendPayout,
  PeRiver,
  QuarterlyResult,
} from '@tickside/core/domain/fundamentals'

/**
 * Display rules for 基本's company history (Yahoo, ADR 0019): growth rates, money units, EPS
 * changes across a loss, when the next monthly revenue is due, the dividend fill and the company
 * calendar with its runs of 停券 folded. Ratios arrive as fractions; signs use U+2212.
 */

const signOf = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '')

/**
 * Which way a company figure moved, for the up/down colours (owner 2026-12-10: revenue and EPS
 * growth and the fill take them, like a price); `null` reads neutral (zero, unknown, 續虧).
 */
export type Trend = 'up' | 'down' | null

/** Text colour of a trend: neutral is `flat`, as `trendClass` gives a zero or missing move. */
export const trendText = (trend: Trend) =>
  trend === 'up' ? 'text-up' : trend === 'down' ? 'text-down' : 'text-flat'

/**
 * The trend of a growth rate as `formatGrowth` shows it: a figure that rounds to 0.0% has no
 * sign there, so it has no colour either.
 */
export function growthTrend(ratio: number | null | undefined): Trend {
  if (ratio == null || !Number.isFinite(ratio)) return null
  const shown = Number((ratio * 100).toFixed(1))
  return shown > 0 ? 'up' : shown < 0 ? 'down' : null
}

/**
 * A growth rate as a signed percentage: one decimal below ±100 %, whole percents from there
 * (+59.7%, −0.6%, +2700%). A financial company's net revenue can swing by thousands of percent
 * (2881: +3185% QoQ, data-sources §13); two decimals there would not fit a 320 px column.
 */
export function formatGrowth(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return '—'
  const percent = Math.abs(ratio) * 100
  // Decided on the rounded value, so 99.96 % reads +100%, not +100.0%.
  const text =
    Number(percent.toFixed(1)) >= 100 ? Math.round(percent).toString() : percent.toFixed(1)
  return `${text === '0.0' ? '' : signOf(ratio)}${text}%`
}

const grouped0 = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
const grouped1 = new Intl.NumberFormat('zh-TW', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export interface MoneyUnit {
  unit: '億元' | '萬元'
  format: (value: number | null | undefined) => string
}

/**
 * One unit for a whole column of NT$ amounts: 億元 with a decimal once any reaches 10 億 (2330's
 * 5,868.9), else whole 萬元 (6550's 190), so a small company does not read 0.0 億. Decided per
 * table, never per value, like the lots in 籌碼.
 */
export function moneyUnit(values: readonly (number | null | undefined)[]): MoneyUnit {
  const large = values.some((v) => v != null && Math.abs(v) >= 1e9)
  return large
    ? { unit: '億元', format: (v) => (v == null ? '—' : grouped1.format(v / 1e8)) }
    : { unit: '萬元', format: (v) => (v == null ? '—' : grouped0.format(v / 1e4)) }
}

const dollars = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
  useGrouping: false,
})

/**
 * NT$ per share (EPS, dividends) with two to four decimals: 29.43, −0.67, 7.00, and ETF payouts as
 * announced (00940's 0.045, 2409's 0.3048), which two decimals would turn into other amounts.
 */
export function formatDollars(value: number | null | undefined, signed = false): string {
  if (value == null) return '—'
  const text = dollars.format(Math.abs(value))
  return `${value < 0 || signed ? signOf(value) : ''}${text}`
}

/**
 * A yearly dividend sum: Yahoo's carries float noise in the fourth decimal (2330's 2023 is
 * 11.2496 for 2.75 × 3 + 3), so it is rounded to three before the usual two-to-four decimals,
 * which keeps an ETF's 0.145.
 */
export const formatDollarSum = (value: number | null | undefined): string =>
  formatDollars(value == null ? value : Number(value.toFixed(3)))

// --- Quarters ------------------------------------------------------------------------------------

/** `2026-Q1` → `2025-Q4`; `back` quarters earlier. */
export function quarterBefore(quarter: string, back = 1): string {
  const year = Number(quarter.slice(0, 4))
  const index = year * 4 + Number(quarter.slice(6)) - 1 - back
  return `${Math.floor(index / 4)}-Q${(index % 4) + 1}`
}

/** `2026-Q3` → `2026 Q3`. */
export const quarterLabel = (quarter: string) => quarter.replace('-', ' ')

/** A change as written in a cell, with the way it went. */
export interface Change {
  text: string
  trend: Trend
}

const NONE: Change = { text: '—', trend: null }
const growth = (ratio: number): Change => ({ text: formatGrowth(ratio), trend: growthTrend(ratio) })

/**
 * How a quarter's EPS moved against an earlier one. A percentage only reads right when both are
 * profits; across a loss it says what happened instead: 轉盈 (up), 轉虧 (down), 續虧 (neutral: a
 * narrower loss is still a loss). `ratio` is Yahoo's own figure, used when both are positive;
 * `base` is `undefined` when the earlier quarter is not in the list, and then only Yahoo's ratio
 * of a profit is shown.
 */
export function epsChange(
  current: number | null,
  base: number | null | undefined,
  ratio: number | null,
): Change {
  if (current === null) return NONE
  // Without the earlier quarter, Yahoo's (now − then) / |then| is only readable up to +100 %:
  // past that the earlier quarter may have been a loss (2409: 0.21 after −0.12 is +275%).
  if (base === undefined || base === null) {
    return current > 0 && ratio !== null && ratio <= 1 ? growth(ratio) : NONE
  }
  if (base > 0 && current >= 0) return growth(ratio ?? (current - base) / base)
  if (base < 0 && current > 0) return { text: '轉盈', trend: 'up' }
  if (base > 0 && current < 0) return { text: '轉虧', trend: 'down' }
  if (base < 0 && current < 0) return { text: '續虧', trend: null }
  return NONE // a quarter at exactly zero against a loss, or a zero base: no percentage reads right
}

export interface QuarterRow extends QuarterlyResult {
  qoq: Change
  yoy: Change
  /** The four quarters ending here, or `null` without all four. */
  trailing: number | null
}

/** Each quarter with its EPS changes and trailing four-quarter sum, newest first. */
export function quarterRows(results: readonly QuarterlyResult[]): QuarterRow[] {
  const byQuarter = new Map(results.map((r) => [r.quarter, r.eps]))
  const epsOf = (quarter: string) => (byQuarter.has(quarter) ? byQuarter.get(quarter) : undefined)
  return results.map((r) => {
    const four = [0, 1, 2, 3]
      .map((back) => epsOf(quarterBefore(r.quarter, back)))
      .filter((eps) => typeof eps === 'number')
    const trailing =
      four.length === 4 ? Math.round(four.reduce((sum, eps) => sum + eps, 0) * 100) / 100 : null
    return {
      ...r,
      qoq: epsChange(r.eps, epsOf(quarterBefore(r.quarter)), r.epsQoq),
      yoy: epsChange(r.eps, epsOf(quarterBefore(r.quarter, 4)), r.epsYoy),
      trailing,
    }
  })
}

const SO_FAR = ['Q1', '上半年', '前三季', '全年']

/**
 * The latest year's EPS so far (2026 前三季 78.76), summed from its single quarters; `null` when
 * one of them is missing rather than a sum of fewer quarters than the label says.
 */
export function yearToDate(
  results: readonly QuarterlyResult[],
): { label: string; eps: number } | null {
  const latest = results[0]
  if (!latest) return null
  const year = latest.quarter.slice(0, 4)
  const n = Number(latest.quarter.slice(6))
  const eps = [...Array(n).keys()]
    .map((i) => results.find((r) => r.quarter === `${year}-Q${i + 1}`)?.eps ?? null)
    .filter((e) => e !== null)
  if (eps.length < n) return null
  return {
    label: `${year} ${SO_FAR[n - 1]}`,
    eps: Math.round(eps.reduce((a, b) => a + b, 0) * 100) / 100,
  }
}

// --- Monthly revenue -----------------------------------------------------------------------------

const monthAfter = (month: string) => {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** `2026-10` → `2026/10`. */
export const monthLabel = (month: string) => `${month.slice(0, 4)}/${Number(month.slice(5, 7))}`

/**
 * When the month after the latest one is due: companies publish a month's revenue by the 10th of
 * the next (data-sources §13), so on 12/10 a company with October still has until today for
 * November; from 12/11 it is late. A 10th that is not a business day moves to the next one
 * (a deadline's last day off work counts the day after; trading days stand in for business
 * days). `today` is `YYYY-MM-DD` (Taipei).
 */
export function nextRevenue(
  latest: string,
  today: string,
  holidays?: HolidayCalendar,
): { month: number; due: string; late: boolean } {
  const next = monthAfter(latest)
  const tenth = `${monthAfter(next)}-10`
  const due = isTaiwanTradingDate(tenth, holidays) ? tenth : nextTaiwanTradingDate(tenth, holidays)
  return {
    month: Number(next.slice(5, 7)),
    due: `${Number(due.slice(5, 7))}/${Number(due.slice(8, 10))}`,
    late: today > due,
  }
}

// --- Dividends -----------------------------------------------------------------------------------

/** Half years stay `H1`/`H2` like `Q2`: 「上半年」 would not fit beside the date at 380 px. */
const PERIODS: Record<string, string> = { FY: '全年' }

/** `2026` `Q2` → `2026 Q2`; `2025` `FY` → `2025 全年`; `2026` `H1` → `2026 H1`. */
export function payoutLabel(payout: DividendPayout): string {
  return `${payout.fiscalYear} ${PERIODS[payout.period] ?? payout.period}`.trim()
}

/** The first ex date of a payout (cash and stock can go ex on different days). */
export function exDateOf(payout: DividendPayout): string | null {
  return [payout.cash?.exDate, payout.stock?.exDate].filter((d) => d != null).toSorted()[0] ?? null
}

/** The last trade and its Taipei date (`YYYY-MM-DD`). */
export interface Trade {
  price: number
  date: string
}

/**
 * The newest payout whose cash has gone ex and not yet come back (填息 in progress), with how far
 * the price has come: the one place a live price adds to the history. `null` when the newest
 * cash payout is upcoming-only, recovered, or its progress cannot be computed (no close before, a
 * stock dividend as well), and without a trade on or after its ex date: on the ex date before the
 * first trade the last trade is the close before, which would read as already filled.
 */
export function fillInProgress(
  payouts: readonly DividendPayout[],
  trade: Trade | null,
): { payout: DividendPayout; progress: number } | null {
  const latest = payouts.find((p) => !p.upcoming && p.cash)
  if (!latest?.cash || latest.cash.recoveryDays != null) return null
  if (!trade || trade.date < latest.cash.exDate) return null
  const progress = fillProgress(latest, trade.price)
  return progress === null ? null : { payout: latest, progress }
}

/**
 * The fill shown as a whole percent from 0 to 100 (a price past the close before has filled), with
 * its trend: above 0 % up, at 0 % neutral. Below the reference is 貼息, shown by `belowReference`
 * instead: as a share of the dividend it explodes (2330 at 2,010 against 2,113 is −1471 % of a
 * 7-dollar dividend).
 */
export function fillPercent(progress: number): { percent: number; trend: Trend } {
  const percent = Math.floor(Math.min(Math.max(progress, 0), 1) * 100)
  return { percent, trend: percent > 0 ? 'up' : null }
}

/**
 * How far the price is under the ex-dividend reference (the close before minus the cash): the
 * gap in dollars and as a ratio of the reference, the way a price change reads. `null` at or above
 * it, or without the close before.
 */
export function belowReference(
  payout: DividendPayout,
  price: number,
): { reference: number; gap: number; ratio: number } | null {
  if (!payout.cash || payout.previousClose === null) return null
  const reference = payout.previousClose - payout.cash.amount
  if (!(price < reference) || reference <= 0) return null
  return { reference, gap: price - reference, ratio: price / reference - 1 }
}

/**
 * The 填息 column of a payout: trading days it took, 「已公告」 before its ex date, the live
 * progress for the one `fillInProgress` found, else 「未填息」. Stock-only payouts have no fill.
 */
export function fillLabel(
  payout: DividendPayout,
  inProgress: { payout: DividendPayout; progress: number } | null,
): string {
  if (payout.upcoming) return '已公告'
  if (!payout.cash) return '—'
  if (payout.cash.recoveryDays != null) return `${payout.cash.recoveryDays} 天`
  if (inProgress?.payout === payout) {
    return inProgress.progress < 0 ? '貼息' : `${fillPercent(inProgress.progress).percent}%`
  }
  return '未填息'
}

// --- Company calendar ----------------------------------------------------------------------------

/** A calendar row; a run of 停券 or 暫停交易 days folds into one with a range. */
export type CalendarRow = CompanyEvent & { from?: string; days?: number }

/**
 * Only these fold: each day of them is its own event. Other bare events with one label (董監質押,
 * 增資股上市) are separate facts even on adjacent rows.
 */
const runKey = (event: CompanyEvent) =>
  event.kind === 'stop-lending'
    ? 'stop'
    : event.kind === 'other' && event.label === '暫停交易'
      ? 'halt'
      : null

/** Days apart beyond which two days are separate runs: a weekend and a holiday fit within it. */
const RUN_GAP_DAYS = 4
const daysBetween = (later: string, earlier: string) =>
  (Date.parse(later) - Date.parse(earlier)) / 86_400_000

/**
 * Folds runs of 停券 (or 暫停交易) days (2330's 30 events hold 13 days of 停券) into one row
 * spanning `from`–`date` with `days` of them, so the calendar shows the meetings and payouts. A
 * run is days of one kind no more than four calendar days apart, whatever else falls on them (a
 * 法說會 on a 停券 day does not cut it). Newest first by each row's first day.
 */
export function foldCalendar(events: readonly CompanyEvent[]): CalendarRow[] {
  const rows = foldRuns(events)
  // A folded row is labelled by its first day, so it takes that day's place: the 法說會 on 9/14
  // comes before 停券 9/10–9/15. Stable: same-day rows keep the source's order.
  return rows.toSorted((a, b) => (startOf(b) > startOf(a) ? 1 : startOf(b) < startOf(a) ? -1 : 0))
}

const startOf = (row: CalendarRow) => row.from ?? row.date

function foldRuns(events: readonly CompanyEvent[]): CalendarRow[] {
  const rows: CalendarRow[] = []
  const open = new Map<string, CalendarRow>()
  for (const event of events) {
    const key = runKey(event)
    if (!key) {
      rows.push({ ...event })
      continue
    }
    const run = open.get(key)
    if (run && daysBetween(run.from ?? run.date, event.date) <= RUN_GAP_DAYS) {
      run.from = event.date
      run.days = (run.days ?? 1) + 1
    } else {
      const row: CalendarRow = { ...event }
      rows.push(row)
      open.set(key, row)
    }
  }
  return rows
}

// --- P/E river -----------------------------------------------------------------------------------

export interface RiverGeometry {
  /** One polygon per gap between adjacent multiples, cheapest first (`points` attribute). */
  bands: string[]
  /** Polylines of each multiple's price (for the hairlines), cheapest first. */
  lines: string[][]
  /** The average price, one polyline per unbroken run. */
  price: string[]
  /** View-box x of month `i`. */
  x: (i: number) => number
  /** View-box y of a price. */
  y: (value: number) => number
  min: number
  max: number
}

/** Polylines through the non-null points of a series, broken where it has none. */
function runs(
  values: readonly (number | null)[],
  x: (i: number) => number,
  y: (v: number) => number,
) {
  const out: string[] = []
  let run: string[] = []
  const close = () => {
    if (run.length === 1) run.push(run[0]!)
    if (run.length > 0) out.push(run.join(' '))
    run = []
  }
  values.forEach((v, i) => {
    if (v === null) close()
    else run.push(`${x(i).toFixed(2)},${y(v).toFixed(2)}`)
  })
  close()
  return out
}

/**
 * The river in a `width` × `height` view box: the scale spans every band and the price, so a price
 * above the dearest multiple is drawn, not clipped. A band is filled only over the months where
 * both of its edges exist. `null` without bands (a loss, an ETF: core leaves them empty).
 */
export function riverGeometry(river: PeRiver, width: number, height: number): RiverGeometry | null {
  const n = river.months.length
  if (river.bands.length < 2 || n < 2) return null
  let [min, max] = [Infinity, -Infinity]
  for (const series of [...river.bands, river.avgPrice]) {
    for (const v of series) {
      if (v === null) continue
      min = Math.min(min, v)
      max = Math.max(max, v)
    }
  }
  if (!Number.isFinite(min)) return null
  const span = max - min || 1
  const x = (i: number) => (i / (n - 1)) * width
  const y = (v: number) => (1 - (v - min) / span) * height
  const bands: string[] = []
  for (let b = 0; b + 1 < river.bands.length; b++) {
    const lower = river.bands[b]!
    const upper = river.bands[b + 1]!
    const months = [...Array(n).keys()].filter((i) => lower[i] != null && upper[i] != null)
    if (months.length < 2) continue
    const top = months.map((i) => `${x(i).toFixed(2)},${y(upper[i]!).toFixed(2)}`)
    const bottom = months.toReversed().map((i) => `${x(i).toFixed(2)},${y(lower[i]!).toFixed(2)}`)
    bands.push([...top, ...bottom].join(' '))
  }
  return {
    bands,
    lines: river.bands.map((series) => runs(series, x, y)),
    price: runs(river.avgPrice, x, y),
    x,
    y,
    min,
    max,
  }
}

/**
 * Where the multiples' labels sit on the right edge (view-box y), dropping any that would overlap
 * the one below by less than `gap`: the cheapest and dearest are kept first, so the range is
 * always readable.
 */
export function riverLabels(
  geometry: RiverGeometry,
  river: PeRiver,
  gap: number,
): { multiple: number; y: number }[] {
  const last = river.bands.map((series) => series.findLast((v) => v !== null) ?? null)
  const all = river.multiples
    .map((multiple, i) => ({ multiple, value: last[i] }))
    .filter((m): m is { multiple: number; value: number } => m.value != null)
    .map((m) => ({ multiple: m.multiple, y: geometry.y(m.value) }))
  if (all.length <= 2) return all
  const kept = [all[0]!, all.at(-1)!]
  for (const label of all.slice(1, -1)) {
    if (kept.every((k) => Math.abs(k.y - label.y) >= gap)) kept.push(label)
  }
  return kept.toSorted((a, b) => a.multiple - b.multiple)
}

// --- Bars ----------------------------------------------------------------------------------------

export interface Bar {
  index: number
  x: number
  y: number
  width: number
  height: number
}

/**
 * Bars against a zero line in a `width` × `height` view box, oldest first: the scale always
 * includes zero, so a loss hangs below the line and a quarter of 0.5 does not look like half of
 * a quarter of 5.5 shifted. A `null` has no bar. `zeroY` is where the line goes.
 */
export function barGeometry(
  values: readonly (number | null)[],
  width: number,
  height: number,
  gap = 0.25,
): { bars: Bar[]; zeroY: number } {
  const present = values.filter((v): v is number => v !== null)
  const max = Math.max(0, ...present)
  const min = Math.min(0, ...present)
  const span = max - min || 1
  const y = (v: number) => ((max - v) / span) * height
  const slot = width / Math.max(values.length, 1)
  const bars = values.flatMap((v, index) =>
    v === null
      ? []
      : [
          {
            index,
            x: index * slot + (slot * gap) / 2,
            y: Math.min(y(v), y(0)),
            width: slot * (1 - gap),
            height: Math.abs(y(v) - y(0)),
          },
        ],
  )
  return { bars, zeroY: y(0) }
}
