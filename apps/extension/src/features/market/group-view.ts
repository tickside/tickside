import { limitState } from '@tickside/core/compute/quote-metrics'
import { parseInstrumentId, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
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
import { compareNames, matchesName } from './rank-view'

/**
 * Display rules for 類股's concept, business-group and electronics lists and for a group's
 * constituents (DESIGN.md「類股」): pure, so ordering, filtering and the limit marks are tested.
 */

/** What 類股 lists: the sector indices of one market, one kind of Yahoo group, or CMoney's groups. */
export type SectorView = 'tse' | 'otc' | StockGroupKind | 'cmoney'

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
  {
    id: 'cmoney',
    label: '族群',
    hint: 'CMoney（股市爆料同學會）的族群：概念、細產業與集團，概念與細產業有 CMoney 自編的族群指數（盤後資料）',
  },
]

/** The stored view: a group kind, else the shared market choice (排行's 全部 shows 上市). */
export function sectorViewOf(kind: string | null, twMarket: string | null): SectorView {
  if (
    kind === 'concept' ||
    kind === 'conglomerate' ||
    kind === 'electronics' ||
    kind === 'cmoney'
  ) {
    return kind
  }
  return twMarket === 'otc' ? 'otc' : 'tse'
}

/**
 * The groups of `kind` whose name contains `filter` (case and width ignored), in stroke order.
 * An empty filter lists them all.
 */
export function groupList(kind: StockGroupKind, filter = ''): StockGroup[] {
  return STOCK_GROUP_NAMES[kind]
    .filter((name) => matchesName(name, filter))
    .toSorted(compareNames)
    .map((name) => ({ kind, name }))
}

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

/**
 * Members listed without a quote (one Yahoo did not answer, or a row of its batch that could not
 * be read, ADR 0022): they are not in the list nor in its counts, and the page says which.
 */
export function unquotedMembersNote(missing: readonly InstrumentId[]): string | null {
  if (missing.length === 0) return null
  const codes = missing.map((id) => parseInstrumentId(id).code)
  const shown = codes.slice(0, 8).join('、')
  const more = codes.length > 8 ? ` 等 ${codes.length} 檔` : ''
  return `另有 ${codes.length} 檔這次沒有取得報價，沒有列出，也不算進上面的漲跌家數：${shown}${more}`
}
