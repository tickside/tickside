import type { HolidayCalendar } from '@tickside/core/domain/market'
import { previousTaiwanTradingDate } from '@tickside/core/domain/publication'
import type { MaBreadth } from '@/queries/ma-breadth'

type Line = MaBreadth['lines'][number]

/**
 * The share of stocks above the line among those above or below it: `null` when neither has any,
 * which is no reading rather than 0%. Above plus below differs per line (a stock too new for the
 * average, or sitting on it, is in neither), so each line has its own denominator.
 */
export function aboveShare(line: Pick<Line, 'above' | 'below'>): number | null {
  const total = line.above + line.below
  return total > 0 ? line.above / total : null
}

/** `27%` from 10% up, `3.4%` under, `<0.1%` for a sliver, `—` without a reading. */
export function formatShare(share: number | null): string {
  if (share === null) return '—'
  if (share === 0) return '0%'
  if (share < 0.001) return '<0.1%'
  return share < 0.1 ? `${(share * 100).toFixed(1)}%` : `${Math.round(share * 100)}%`
}

/** `12/11`, or `2025/12/11` outside `year`. */
export function shortDate(date: string, year: string): string {
  const [y, m, d] = date.split('-')
  const md = `${Number(m)}/${Number(d)}`
  return y === year ? md : `${y}/${md}`
}

export interface BreadthRow {
  period: Line['period']
  label: string
  above: number
  below: number
  share: number | null
  /** The bar's above part as a CSS width; `null` draws an empty track. */
  width: string | null
}

export function breadthRows(lines: readonly Line[]): BreadthRow[] {
  return lines.map((line) => {
    const share = aboveShare(line)
    return {
      period: line.period,
      label: `${line.period}日線`,
      above: line.above,
      below: line.below,
      share,
      width: share === null ? null : `${share * 100}%`,
    }
  })
}

export type HistoryRow =
  | { kind: 'day'; date: string; label: string; shares: (number | null)[] }
  /** Trading days with no record between two rows: the section was not open on them. */
  | { kind: 'gap'; label: string; days: number }

/** Never walk further than this looking for the trading days in a gap. */
const MAX_GAP_WALK = 800

/** Trading days strictly between `older` and `newer`, newest first. */
function tradingDaysBetween(newer: string, older: string, holidays?: HolidayCalendar): string[] {
  const days: string[] = []
  let day = previousTaiwanTradingDate(newer, holidays)
  while (day > older && days.length < MAX_GAP_WALK) {
    days.push(day)
    day = previousTaiwanTradingDate(day, holidays)
  }
  return days
}

/**
 * The recorded days before `current` (the date on screen above, left out here), newest first,
 * each with its lines' shares in `periods` order, and a gap row wherever trading days between two
 * of them (or between `current` and the newest) have no record. `limit` caps the day rows, and the
 * gaps after the last one shown are left out.
 */
export function historyRows(
  records: readonly { date: string; lines: readonly Line[] }[],
  {
    current,
    periods,
    year,
    holidays,
    limit = Infinity,
  }: {
    current?: string
    periods: readonly Line['period'][]
    year: string
    holidays?: HolidayCalendar
    limit?: number
  },
): HistoryRow[] {
  const rows: HistoryRow[] = []
  let newer = current
  let shown = 0
  for (const record of records) {
    if (current !== undefined && record.date >= current) continue
    if (shown >= limit) break
    if (newer !== undefined) {
      const missing = tradingDaysBetween(newer, record.date, holidays)
      if (missing.length > 0) {
        const last = shortDate(missing[0]!, year)
        const first = shortDate(missing.at(-1)!, year)
        rows.push({
          kind: 'gap',
          label:
            missing.length === 1
              ? `${last} 沒有紀錄`
              : `${first}–${last} 沒有紀錄（${missing.length} 個交易日）`,
          days: missing.length,
        })
      }
    }
    rows.push({
      kind: 'day',
      date: record.date,
      label: shortDate(record.date, year),
      shares: periods.map((period) => {
        const line = record.lines.find((l) => l.period === period)
        return line ? aboveShare(line) : null
      }),
    })
    newer = record.date
    shown += 1
  }
  return rows
}

/** How many day rows `historyRows` would give without a limit. */
export const historyDays = (records: readonly { date: string }[], current?: string) =>
  records.filter((r) => current === undefined || r.date < current).length
