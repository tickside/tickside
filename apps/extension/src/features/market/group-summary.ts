import type { GroupBreadth } from '@tickside/core/compute/group-breadth'
import type { StockGroupKind } from '@tickside/core/domain/stock-groups'

/**
 * Words and shapes shared by every screen that names a group or shows a group's breadth (the
 * search, the watchlist's 整組漲跌), kept apart from `group-view.ts`: that one holds the 201 group
 * names, which must not ride into the first load or the search box with these.
 */

/** The group kinds' nouns, as the page writes them (「篩選 101 個概念」「概念股 · 32 檔」). */
export const GROUP_NOUN: Record<StockGroupKind, string> = {
  concept: '概念',
  conglomerate: '集團',
  electronics: '電子產業',
}

/** Widths of the up / flat / down bar; all zero when nothing traded. */
export function breadthParts(breadth: GroupBreadth): { up: string; flat: string; down: string } {
  const total = breadth.up + breadth.flat + breadth.down
  const share = (n: number) => `${total === 0 ? 0 : (n / total) * 100}%`
  return { up: share(breadth.up), flat: share(breadth.flat), down: share(breadth.down) }
}

export const MEAN_HINT =
  '各檔漲跌幅的簡單平均：每檔權重相同，不是指數，大型股和小型股一樣重。還沒有成交的不算'
export const MEDIAN_HINT =
  '各檔漲跌幅排在中間的那一檔（偶數檔時取中間兩檔的平均），不受少數大漲大跌的股票影響。還沒有成交的不算'
