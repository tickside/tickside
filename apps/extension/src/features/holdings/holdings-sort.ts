import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'

/**
 * Header sorts of 帳務's two lists (庫存, 已實現). View-only and per device, like the watchlist's:
 * the unsorted order is each list's own (庫存 by market value, 已實現 the most recent first), and
 * the 合計 row stays on top whatever the order.
 */
export type HoldingsSort = WatchlistSort

/** The name column sorts by code: the order a broker's statement lists positions in. */
export const CODE_COLUMN = 'code'

/**
 * Header click cycle: a figure biggest first, then smallest, then off; the code column the other
 * way round (smallest first, as a statement reads).
 */
export function nextHoldingsSort(
  current: HoldingsSort | null,
  column: string,
): HoldingsSort | null {
  const first = column === CODE_COLUMN ? 'asc' : 'desc'
  if (current?.column !== column) return { column, direction: first }
  return current.direction === first
    ? { column, direction: first === 'asc' ? 'desc' : 'asc' }
    : null
}

/** The stored sort when it names one of the list's columns, else unsorted. */
export function holdingsSortOf(
  stored: HoldingsSort | null | undefined,
  columns: readonly string[],
): HoldingsSort | null {
  return stored && (stored.column === CODE_COLUMN || columns.includes(stored.column))
    ? stored
    : null
}

/**
 * `rows` in the sort's order. A row without the figure (no quote yet, payouts missing, nothing
 * sold) goes last whichever the direction, and ties keep the list's own order.
 */
export function sortRows<T>(
  rows: readonly T[],
  sort: HoldingsSort | null,
  codeOf: (row: T) => string,
  valueOf: (row: T, column: string) => number | null,
): readonly T[] {
  if (!sort) return rows
  const sign = sort.direction === 'asc' ? 1 : -1
  const keyed = rows.map((row, index) => ({
    row,
    index,
    code: codeOf(row),
    value: sort.column === CODE_COLUMN ? null : valueOf(row, sort.column),
  }))
  return keyed
    .toSorted((a, b) => {
      if (sort.column === CODE_COLUMN) {
        return sign * a.code.localeCompare(b.code, 'en') || a.index - b.index
      }
      if (a.value === null || b.value === null) {
        if (a.value === b.value) return a.index - b.index
        return a.value === null ? 1 : -1
      }
      return sign * (a.value - b.value) || a.index - b.index
    })
    .map((entry) => entry.row)
}
