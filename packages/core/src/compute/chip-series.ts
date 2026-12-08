import type { StockInstitutionalDay, StockMarginDay } from '../domain/chips'
import { changeOver, netStreak } from './chips'

/**
 * Compact per-stock chip history for alert conditions (docs/plans/alerts-v2.md, phase D): just
 * the columns the conditions read, oldest first, so a cached copy stays small.
 */

/** Days kept: a streak counts up to this many days (Yahoo gives up to 210 in one request). */
export const CHIP_SERIES_DAYS = 60

/** Daily net buying in lots (張) by foreign investors and investment trusts. */
export interface InstitutionalSeries {
  date: string[]
  foreign: number[]
  trust: number[]
}

/** Daily margin (融資) balance in lots. */
export interface MarginSeries {
  date: string[]
  margin: number[]
}

export function institutionalSeries(
  days: readonly StockInstitutionalDay[],
): InstitutionalSeries | null {
  const kept = days.slice(-CHIP_SERIES_DAYS)
  if (kept.length === 0) return null
  return {
    date: kept.map((d) => d.date),
    foreign: kept.map((d) => d.foreign.net),
    trust: kept.map((d) => d.trust.net),
  }
}

export function marginSeries(days: readonly StockMarginDay[]): MarginSeries | null {
  const kept = days.slice(-CHIP_SERIES_DAYS)
  if (kept.length === 0) return null
  return { date: kept.map((d) => d.date), margin: kept.map((d) => d.margin.balance) }
}

/** The data date of a series: its latest day. */
export const seriesDate = (series: { date: readonly string[] }): string | null =>
  series.date.at(-1) ?? null

/** The latest day's net buying (negative: net selling), lots. */
export function latestNet(series: InstitutionalSeries, group: 'foreign' | 'trust'): number | null {
  return series[group].at(-1) ?? null
}

/** Days in a row of net buying (positive) or selling (negative) up to the latest day. */
export function buyingStreak(series: InstitutionalSeries, group: 'foreign' | 'trust'): number {
  return netStreak(series[group])
}

/** The margin balance's change on the latest day, lots; `null` with one day only. */
export function marginChange(series: MarginSeries): number | null {
  return changeOver(series.margin, 1)
}
