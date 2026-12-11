import { limitState } from '@tickside/core/compute/quote-metrics'
import type { GroupBreadth } from '@tickside/core/compute/group-breadth'
import { venueOf } from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'
import { change, changeRatio, type Quote } from '@tickside/core/domain/quote'
import {
  findStockGroup,
  STOCK_GROUP_NAMES,
  type StockGroup,
  type StockGroupKind,
} from '@tickside/core/domain/stock-groups'
import { formatCompact } from '@/ui/format'

import type { QuoteRow } from './QuoteRows.vue'

/**
 * Display rules for 類股's concept, business-group and electronics lists and for a group's
 * constituents (DESIGN.md「類股」): pure, so ordering, filtering and the limit marks are tested.
 */

/** What 類股 lists: the sector indices of one market, or one kind of Yahoo group. */
export type SectorView = 'tse' | 'otc' | StockGroupKind

export const SECTOR_VIEWS: readonly { id: SectorView; label: string; hint: string }[] = [
  { id: 'tse', label: '上市', hint: '上市類股指數' },
  { id: 'otc', label: '上櫃', hint: '上櫃類股指數' },
  { id: 'concept', label: '概念', hint: '概念股（Yahoo 股市的分類，上市櫃合併）' },
  { id: 'conglomerate', label: '集團', hint: '集團股（Yahoo 股市的分類，上市櫃合併）' },
  {
    id: 'electronics',
    label: '電子產業',
    hint: '電子產業細分（Yahoo 股市的分類，上市櫃合併），比電子類股指數分得細',
  },
]

/** The group kinds' nouns, as the page writes them (「篩選 101 個概念」「概念股 · 32 檔」). */
export const GROUP_NOUN: Record<StockGroupKind, string> = {
  concept: '概念',
  conglomerate: '集團',
  electronics: '電子產業',
}

/** The stored view: a group kind, else the shared market choice (排行's 全部 shows 上市). */
export function sectorViewOf(kind: string | null, twMarket: string | null): SectorView {
  if (kind === 'concept' || kind === 'conglomerate' || kind === 'electronics') return kind
  return twMarket === 'otc' ? 'otc' : 'tse'
}

// Stroke order for Chinese (the usual index order in Taiwan): names starting with a digit come
// first (3D感測, 5G), Latin ones last. Yahoo's own order follows nothing a reader can predict.
const collator = new Intl.Collator('zh-Hant-TW', { sensitivity: 'base', numeric: true })

/**
 * The groups of `kind` whose name contains `filter` (case and width ignored), in stroke order.
 * An empty filter lists them all.
 */
export function groupList(kind: StockGroupKind, filter = ''): StockGroup[] {
  const needle = normalize(filter)
  return STOCK_GROUP_NAMES[kind]
    .filter((name) => needle === '' || normalize(name).includes(needle))
    .toSorted(collator.compare)
    .map((name) => ({ kind, name }))
}

const normalize = (text: string) => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '')

/**
 * Empty cells that complete the last row of a name grid of `count` cells, two columns below
 * 32rem and three from there, so the row's hairline runs the full width. Each entry is the
 * cell's visibility classes; the second filler only ever shows in three columns.
 */
export function gridFillers(count: number): string[] {
  const inTwo = count % 2 === 0 ? 0 : 1
  const inThree = (3 - (count % 3)) % 3
  return [1, 2].flatMap((n) => {
    if (n > inTwo && n > inThree) return []
    return [
      `${n <= inTwo ? 'block' : 'hidden'} ${n <= inThree ? '@[32rem]:block' : '@[32rem]:hidden'}`,
    ]
  })
}

export const RECENT_LIMIT = 8

/** `group` moved to the front of the recently opened groups (kept to `RECENT_LIMIT`). */
export function rememberGroup(
  recent: readonly { kind: string; name: string }[] | null,
  group: StockGroup,
): { kind: string; name: string }[] {
  const rest = (recent ?? []).filter((g) => g.kind !== group.kind || g.name !== group.name)
  return [{ kind: group.kind, name: group.name }, ...rest].slice(0, RECENT_LIMIT)
}

/** The stored recent groups of `kind` that still exist, newest first. */
export function recentOf(
  stored: readonly { kind: string; name: string }[] | null,
  kind: StockGroupKind,
): StockGroup[] {
  return (stored ?? []).flatMap((g) => {
    if (g.kind !== kind) return []
    const group = findStockGroup(kind, g.name)
    return group ? [group] : []
  })
}

/**
 * Constituents as market-list rows, best first. Limit marks come from the quote's limit prices
 * (`limitState`), the same rule `groupBreadth` counts by, so the header's 跌停 count matches the
 * inverted prices below; a day high or low at a limit the price has left is 漲停打開／跌停打開.
 * `withMarket` writes 上市／上櫃 after the code (a group mixes both).
 */
export function constituentRows(quotes: readonly Quote[], withMarket: boolean): QuoteRow[] {
  return quotes
    .map((q) => {
      const limit = limitState(q)
      return {
        id: q.id,
        name: q.name,
        price: q.price,
        change: change(q),
        changeRatio: changeRatio(q),
        limitUp: limit === 'limit-up',
        limitDown: limit === 'limit-down',
        limitUpOpened:
          limit === null && q.limitUp !== null && q.high !== null && q.high >= q.limitUp,
        limitDownOpened:
          limit === null && q.limitDown !== null && q.low !== null && q.low <= q.limitDown,
        extra: formatCompact(q.volume),
        note: withMarket ? MARKETS[venueOf(q.id)].label : undefined,
      }
    })
    .toSorted((a, b) => (b.changeRatio ?? -Infinity) - (a.changeRatio ?? -Infinity))
}

/** Widths of the up / flat / down bar; all zero when nothing traded. */
export function breadthParts(breadth: GroupBreadth): { up: string; flat: string; down: string } {
  const total = breadth.up + breadth.flat + breadth.down
  const share = (n: number) => `${total === 0 ? 0 : (n / total) * 100}%`
  return { up: share(breadth.up), flat: share(breadth.flat), down: share(breadth.down) }
}

export const MEAN_HINT =
  '成分股漲跌幅的簡單平均：每檔權重相同，不是指數，大型股和小型股一樣重。還沒有成交的不算'
export const MEDIAN_HINT =
  '成分股漲跌幅排在中間的那一檔（偶數檔時取中間兩檔的平均），不受少數大漲大跌的股票影響。還沒有成交的不算'
