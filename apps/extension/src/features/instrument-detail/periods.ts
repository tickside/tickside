import type { CandlePeriod } from '@tickside/core/domain/candle'

/** The technical chart's periods, in display order (native Yahoo periods, data-sources.md §2.1). */
export const PERIODS: readonly { label: string; period: CandlePeriod }[] = [
  { label: '5分', period: '5m' },
  { label: '15分', period: '15m' },
  { label: '60分', period: '60m' },
  { label: '日', period: 'd' },
  { label: '週', period: 'w' },
  { label: '月', period: 'm' },
]

/** The remembered period, or 日. */
export function periodOf(stored: string | null): CandlePeriod {
  return PERIODS.find((p) => p.period === stored)?.period ?? 'd'
}
