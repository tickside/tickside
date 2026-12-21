/**
 * Watchlist column registry and the views built from it. Every column declares the data it needs,
 * so the panel only starts the queries the visible columns require (docs/architecture/overview.md
 * "按需取得、按需計算"). Adding a column = an entry here + a case in WatchlistCell.vue.
 */
import type { TechnicalSnapshot } from '@tickside/core/compute/technical'
import { amplitude } from '@tickside/core/compute/quote-metrics'
import { changeRatio, type Quote } from '@tickside/core/domain/quote'
import type { IntradayFigures } from '@tickside/core/compute/quote-metrics'

/**
 * `intraday`: today's 1-minute bars; `daily`: daily history; `extras`: Yahoo's intraday
 * statistics (average price, 內外盤, previous volume), one batched request for the group.
 */
export type DataNeed = 'quote' | 'intraday' | 'daily' | 'extras'

/** What a row knows when a column sorts it. */
export interface RowData {
  quote: Quote
  technical: TechnicalSnapshot | null
  figures: IntradayFigures | null
}

export interface ColumnDef {
  id: string
  label: string
  /** Header tooltip for labels that need explaining. */
  hint?: string
  /**
   * Tailwind classes shared by header and cells: the width, plus a container-query rule for
   * columns that give way first when the panel is narrow (the table is an `@container`).
   */
  width: string
  needs: readonly DataNeed[]
  /** Value the header sorts by; columns without one are not sortable. */
  sortValue?: (row: RowData) => number | null
}

export const COLUMNS: readonly ColumnDef[] = [
  {
    id: 'sparkline',
    label: '走勢',
    width: 'w-12 @[22rem]:w-16 @[32rem]:w-32',
    needs: ['intraday'],
  },
  {
    id: 'price',
    label: '成交',
    width: 'w-16 @[22rem]:w-20 @[32rem]:w-24',
    needs: ['quote'],
    sortValue: ({ quote }) => quote.price,
  },
  {
    id: 'change',
    label: '漲跌',
    width: 'w-16 @[32rem]:w-20',
    needs: ['quote'],
    sortValue: ({ quote }) => changeRatio(quote),
  },
  {
    id: 'volume',
    label: '成交量',
    width: 'hidden w-16 @[22rem]:block',
    needs: ['quote'],
    sortValue: ({ quote }) => quote.volume,
  },
  {
    id: 'open',
    label: '開盤',
    width: 'w-16',
    needs: ['quote'],
    sortValue: ({ quote }) => quote.open,
  },
  {
    id: 'high',
    label: '最高',
    width: 'w-16',
    needs: ['quote'],
    sortValue: ({ quote }) => quote.high,
  },
  {
    id: 'low',
    label: '最低',
    width: 'w-16',
    needs: ['quote'],
    sortValue: ({ quote }) => quote.low,
  },
  {
    id: 'prevClose',
    label: '昨收',
    width: 'w-16',
    needs: ['quote'],
    sortValue: ({ quote }) => quote.prevClose,
  },
  {
    id: 'amplitude',
    label: '振幅',
    width: 'w-14',
    needs: ['quote'],
    sortValue: ({ quote }) => amplitude(quote),
  },
  {
    id: 'avgPrice',
    label: '均價',
    hint: '今天成交的量加權平均價（成交值 ÷ 成交量）。指數與期貨沒有',
    width: 'w-16',
    needs: ['quote', 'extras'],
    sortValue: ({ figures }) => figures?.avgPrice ?? null,
  },
  {
    id: 'outsideShare',
    label: '外盤比',
    hint: '外盤（買方以賣價成交）占內外盤合計的比例，本時段累計（期貨夜盤只算夜盤）；高於 50% 表示買方較積極。集合競價沒有主動方，Yahoo 不計開盤競價、收盤競價大多算成外盤，所以收盤後會偏高',
    width: 'w-12',
    needs: ['quote', 'extras'],
    sortValue: ({ figures }) => figures?.outsideShare ?? null,
  },
  {
    id: 'prevVolume',
    label: '昨量',
    hint: '前一個交易日的成交量。期貨夜盤屬於下一個交易日，所以日盤收盤後是最近一個日盤的量',
    width: 'w-16',
    needs: ['quote', 'extras'],
    sortValue: ({ figures }) => figures?.prevVolume ?? null,
  },
  {
    id: 'volumeRatio',
    label: '今/昨量',
    hint: '今天的成交量是昨量的幾 %。沒有依時間校正，盤中會一路上升，收盤後才是全天的比較；期貨夜盤只算夜盤的量，不和日盤比',
    // Gives way first in a narrow panel, like the volume column.
    width: 'hidden w-14 @[22rem]:block',
    needs: ['quote', 'extras'],
    sortValue: ({ figures }) => figures?.volumeRatio ?? null,
  },
  {
    id: 'ma20Gap',
    label: '距月線',
    hint: '成交價與 20 日均線的距離',
    width: 'w-14',
    needs: ['quote', 'daily'],
    sortValue: ({ technical }) => technical?.ma20Gap ?? null,
  },
  {
    id: 'return5d',
    label: '5日',
    hint: '與 5 個交易日前收盤價相比',
    width: 'w-14',
    needs: ['quote', 'daily'],
    sortValue: ({ technical }) => technical?.return5d ?? null,
  },
  {
    id: 'range52w',
    label: '52週',
    hint: '在 52 週高低區間的位置：0% 為最低、100% 為最高',
    width: 'hidden w-12 @[22rem]:block',
    needs: ['quote', 'daily'],
    sortValue: ({ technical }) => technical?.range52w ?? null,
  },
]

/**
 * Preset column sets, like the view tabs of desktop trading apps. `custom` shows the user's own
 * selection. Each preset keeps to what fits a 400 px popup next to the name.
 */
export interface ViewDef {
  id: 'trend' | 'quote' | 'intraday' | 'technical' | 'custom'
  label: string
  /** The label in work mode's terminal theme, free of market words (the usual one is its hover). */
  terminal: string
  columns: readonly string[] | null
}

export const VIEWS: readonly ViewDef[] = [
  { id: 'trend', label: '走勢', terminal: 'spark', columns: ['sparkline', 'price', 'change'] },
  { id: 'quote', label: '報價', terminal: 'basic', columns: ['price', 'change', 'volume'] },
  {
    id: 'intraday',
    label: '盤中',
    terminal: 'live',
    columns: ['price', 'change', 'outsideShare', 'volumeRatio'],
  },
  {
    id: 'technical',
    label: '技術',
    terminal: 'stats',
    columns: ['change', 'ma20Gap', 'return5d', 'range52w'],
  },
  { id: 'custom', label: '自訂', terminal: 'custom', columns: null },
]

/** Glanceable by default: price, change and the intraday line. */
export const DEFAULT_COLUMN_IDS: readonly string[] = VIEWS[0]!.columns!

/**
 * The view in effect. Users who picked columns before views existed (no stored view, custom
 * columns) keep seeing their own selection.
 */
export function resolveView(viewId: string | null, customIds: readonly string[] | null): ViewDef {
  return (
    VIEWS.find((view) => view.id === viewId) ??
    (viewId === null && customIds ? VIEWS.find((view) => view.id === 'custom')! : VIEWS[0]!)
  )
}

/** Custom columns in registry order; unknown ids (e.g. from a newer version) are ignored. */
export function resolveColumns(ids: readonly string[] | null): ColumnDef[] {
  const selected = new Set(ids ?? DEFAULT_COLUMN_IDS)
  return COLUMNS.filter((column) => selected.has(column.id))
}

/** Columns of a view, in the view's own order. */
export function viewColumns(view: ViewDef, customIds: readonly string[] | null): ColumnDef[] {
  if (!view.columns) return resolveColumns(customIds)
  return view.columns.flatMap((id) => COLUMNS.find((column) => column.id === id) ?? [])
}

export function columnsNeed(columns: readonly ColumnDef[], need: DataNeed): boolean {
  return columns.some((column) => column.needs.includes(need))
}
