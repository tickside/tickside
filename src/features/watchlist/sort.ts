import type { InstrumentId } from '@/domain/instrument'
import type { Quote } from '@/domain/quote'
import type { WatchlistSort } from '@/platform/user-data/ui-state-storage'

import { COLUMNS } from './columns'

/**
 * The display order of a group under a header sort. Sorting is view-only: the stored order is
 * untouched. Rows without a value (no quote yet, no trade today) always go last, in their stored
 * order, whichever the direction.
 */
export function sortItems(
  items: readonly InstrumentId[],
  sort: WatchlistSort | null,
  quotes: Partial<Record<InstrumentId, Quote>>,
): readonly InstrumentId[] {
  const valueOf = sort && COLUMNS.find((column) => column.id === sort.column)?.sortValue
  if (!sort || !valueOf) return items
  const sign = sort.direction === 'asc' ? 1 : -1
  const keyed = items.map((id, index) => {
    const quote = quotes[id]
    return { id, index, value: quote ? valueOf(quote) : null }
  })
  keyed.sort((a, b) => {
    if (a.value === null || b.value === null) {
      if (a.value === b.value) return a.index - b.index
      return a.value === null ? 1 : -1
    }
    return (a.value - b.value) * sign || a.index - b.index
  })
  return keyed.map((entry) => entry.id)
}

/** Header click cycle: descending first (biggest movers on top), then ascending, then off. */
export function nextSort(current: WatchlistSort | null, column: string): WatchlistSort | null {
  if (current?.column !== column) return { column, direction: 'desc' }
  return current.direction === 'desc' ? { column, direction: 'asc' } : null
}
