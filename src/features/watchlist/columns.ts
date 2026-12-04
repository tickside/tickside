/**
 * Watchlist column registry: every optional column declares the data it needs, so the panel only
 * starts the queries required by the visible columns (docs/architecture/overview.md
 * "按需取得、按需計算"). Adding a column = an entry here + a case in WatchlistCell.vue.
 */
import { amplitude } from '@/compute/quote-metrics'
import { changeRatio, type Quote } from '@/domain/quote'

export type DataNeed = 'quote' | 'intraday'

export interface ColumnDef {
  id: string
  label: string
  /**
   * Tailwind classes shared by header and cells: the width, plus a container-query rule for
   * columns that give way first when the panel is narrow (the table is an `@container`).
   */
  width: string
  needs: readonly DataNeed[]
  /** Value the header sorts by; columns without one are not sortable. */
  sortValue?: (quote: Quote) => number | null
}

export const COLUMNS: readonly ColumnDef[] = [
  { id: 'sparkline', label: '走勢', width: 'hidden w-16 @[22rem]:block', needs: ['intraday'] },
  { id: 'price', label: '成交', width: 'w-20', needs: ['quote'], sortValue: (q) => q.price },
  { id: 'change', label: '漲跌', width: 'w-16', needs: ['quote'], sortValue: changeRatio },
  { id: 'volume', label: '成交量', width: 'w-16', needs: ['quote'], sortValue: (q) => q.volume },
  { id: 'open', label: '開盤', width: 'w-16', needs: ['quote'], sortValue: (q) => q.open },
  { id: 'high', label: '最高', width: 'w-16', needs: ['quote'], sortValue: (q) => q.high },
  { id: 'low', label: '最低', width: 'w-16', needs: ['quote'], sortValue: (q) => q.low },
  {
    id: 'prevClose',
    label: '昨收',
    width: 'w-16',
    needs: ['quote'],
    sortValue: (q) => q.prevClose,
  },
  { id: 'amplitude', label: '振幅', width: 'w-14', needs: ['quote'], sortValue: amplitude },
]

/** Glanceable by default: price, change and the intraday line. Everything else is opt-in. */
export const DEFAULT_COLUMN_IDS: readonly string[] = ['sparkline', 'price', 'change']

/** Visible columns in registry order; unknown ids (e.g. from a newer version) are ignored. */
export function resolveColumns(ids: readonly string[] | null): ColumnDef[] {
  const selected = new Set(ids ?? DEFAULT_COLUMN_IDS)
  return COLUMNS.filter((column) => selected.has(column.id))
}

export function columnsNeed(columns: readonly ColumnDef[], need: DataNeed): boolean {
  return columns.some((column) => column.needs.includes(need))
}
