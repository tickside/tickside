import type { MonthlyRevenue } from '../domain/fundamentals'

/** The latest month when its revenue is the highest of the months known. */
export interface RevenueRecord {
  /** `YYYY-MM`. */
  month: string
  revenue: number
  yoy: number | null
  /** Months compared, this one included. */
  months: number
}

/** Fewer months say little: a year would only compare the seasons. */
const MIN_MONTHS = 36

/** `months` newest first, up to 60 (Yahoo), so this is a record of those years, not of all time. */
export function revenueRecord(months: readonly MonthlyRevenue[]): RevenueRecord | null {
  const [latest, ...earlier] = months
  if (!latest || months.length < MIN_MONTHS) return null
  if (latest.revenue <= 0 || earlier.some(({ revenue }) => revenue >= latest.revenue)) return null
  return { month: latest.month, revenue: latest.revenue, yoy: latest.yoy, months: months.length }
}
