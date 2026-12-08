import { publicationStatus, type PostCloseDataset } from '@tickside/core/domain/publication'
import type { HolidayCalendar } from '@tickside/core/domain/market'

/**
 * Display helpers for 籌碼: lots (張), NT$ in 億元, streaks and the date a post-close figure
 * describes. Signed values use U+2212 like the rest of the app.
 */

const lots = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
const oneDecimal = new Intl.NumberFormat('zh-TW', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

const signOf = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '')

/**
 * Whether a column of lots is shown in 萬: once any value in it reaches a million (an ETF's 20-day
 * sum), so the column still fits a 320 px panel. Decided per column, never per value: mixing
 * `−984,515` and `−134萬` in one right-aligned column would make the larger number look smaller.
 */
export function inWan(values: readonly (number | null | undefined)[]): boolean {
  return values.some((v) => v != null && Math.abs(v) >= 1e6)
}

const magnitude = (abs: number, wan: boolean) =>
  wan ? `${oneDecimal.format(abs / 1e4)}萬` : lots.format(abs)

/** Lots or contracts with a sign: 6848 → +6,848, −337 → −337, 0 → 0; in 萬: −133.7萬. */
export function formatSignedCount(value: number | null | undefined, wan = false): string {
  if (value == null) return '—'
  return `${signOf(value)}${magnitude(Math.abs(value), wan)}`
}

/** Lots or contracts without a sign: 12,345; in 萬: 24.0萬. */
export function formatCount(value: number | null | undefined, wan = false): string {
  return value == null ? '—' : magnitude(value, wan)
}

/** NT$ as 億元 with one decimal, signed: −41,218,359,239 → −412.2. */
export function formatSignedYi(value: number | null | undefined): string {
  if (value == null) return '—'
  return `${signOf(value)}${oneDecimal.format(Math.abs(value) / 1e8)}`
}

/** NT$ as 億元 with one decimal, unsigned: 326,602,340,193 → 3,266.0. */
export function formatYi(value: number | null | undefined): string {
  return value == null ? '—' : oneDecimal.format(value / 1e8)
}

/** A ratio as a percentage with two decimals: 0.579 → 57.90%. */
export function formatRatio(ratio: number | null | undefined): string {
  return ratio == null ? '—' : `${(ratio * 100).toFixed(2)}%`
}

/** A signed ratio as a percentage with two decimals: −0.0827 → −8.27%, 0 → 0.00%. */
export function formatSignedRatio(ratio: number | null | undefined): string {
  if (ratio == null) return '—'
  const percent = (Math.abs(ratio) * 100).toFixed(2)
  // Rounding can turn a tiny value into 0.00; it then carries no sign, like an exact 0.
  return `${percent === '0.00' ? '' : signOf(ratio)}${percent}%`
}

/** A percentile rank (0–1) as a whole percent: 0.0833 → 8%, 1 → 100%. */
export function formatPercentile(rank: number | null | undefined): string {
  return rank == null ? '—' : `${Math.round(rank * 100)}%`
}

/** A change of a ratio in percentage points, signed: 0.0002 → +0.02. */
export function formatPointChange(change: number | null | undefined): string {
  if (change == null) return '—'
  // Round the magnitude so −0.015 points shows as −0.02, like +0.015 shows as +0.02.
  const points = (Math.sign(change) * Math.round(Math.abs(change) * 10_000)) / 100
  return `${signOf(points)}${Math.abs(points).toFixed(2)}`
}

/** Consecutive buying or selling days: 3 → 連買 3, −2 → 連賣 2, 0 → —. */
export function formatStreak(streak: number): string {
  if (streak === 0) return '—'
  return `${streak > 0 ? '連買' : '連賣'} ${Math.abs(streak)}`
}

/** Consecutive days a position grew or shrank: 3 → 連增 3, −2 → 連減 2, 0 → —. */
export function formatChangeStreak(streak: number): string {
  if (streak === 0) return '—'
  return `${streak > 0 ? '連增' : '連減'} ${Math.abs(streak)}`
}

/** `2004-04-07` → `2004/4/7`, for dates outside the current year. */
export function slashDate(iso: string): string {
  return `${iso.slice(0, 4)}/${shortDate(iso)}`
}

/** `2026-12-04` → `12/4`. */
export function shortDate(iso: string): string {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
}

export interface PostCloseNote {
  /** What the figures describe, e.g. `12/4`. */
  date: string
  /** Extra state, or `null` when the latest data is in. */
  note: string | null
  /** `true` when the source is behind its schedule (shown with the warning icon). */
  late: boolean
}

/**
 * The date a post-close figure describes, and whether a newer day is still due today or overdue.
 * During the session the latest data is the previous trading day's; the label says so instead of
 * implying it is today's.
 */
export function postCloseNote(
  dataset: PostCloseDataset,
  latest: string,
  now: Date,
  holidays?: HolidayCalendar,
): PostCloseNote {
  const status = publicationStatus(dataset, latest, now, holidays)
  if (status.pending) {
    return { date: shortDate(latest), note: `今日 ${status.pending.dueBy} 後公布`, late: false }
  }
  if (!status.upToDate) {
    return { date: shortDate(latest), note: `${shortDate(status.expected)} 尚未公布`, late: true }
  }
  return { date: shortDate(latest), note: null, late: false }
}

/** `12/4` in `currentYear`, `2025/12/5` outside it. */
export function datedIn(iso: string, currentYear: string): string {
  return iso.slice(0, 4) === currentYear ? shortDate(iso) : slashDate(iso)
}

/**
 * TDCC's 15 holding levels in lots (張, 1,000 shares; an ETF's units count the same way): level 1
 * is under one lot, 2 is 1–5 lots (1,000–5,000 shares) … 15 is over 1,000 lots.
 */
const BRACKETS = [
  '未滿 1 張',
  '1–5 張',
  '5–10 張',
  '10–15 張',
  '15–20 張',
  '20–30 張',
  '30–40 張',
  '40–50 張',
  '50–100 張',
  '100–200 張',
  '200–400 張',
  '400–600 張',
  '600–800 張',
  '800–1,000 張',
  '1,000 張以上',
] as const

export function bracketLabel(level: number): string {
  return BRACKETS[level - 1] ?? `第 ${level} 級`
}

/**
 * How long a throttled load still takes, as people read it (DESIGN.md 提示與可發現性 5: the wait,
 * not the rate limit): under 5 s "幾秒", then 5 s steps, then whole minutes.
 */
export function formatRemaining(seconds: number): string {
  if (seconds < 5) return '幾秒'
  const rounded = Math.ceil(seconds / 5) * 5
  if (rounded < 60) return `約 ${rounded} 秒`
  return `約 ${Math.ceil(seconds / 60)} 分鐘`
}
