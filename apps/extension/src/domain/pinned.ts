import {
  isInstrumentId,
  NASDAQ,
  TAIEX,
  TPEX_INDEX,
  TX_NEAR,
  type InstrumentId,
} from '@tickside/core/domain/instrument'

/**
 * The pinned strip above every section: any instruments the user wants in constant view
 * (indices by default, but stocks, futures and US symbols too). Stored in synced settings.
 */
export const DEFAULT_PINNED: readonly InstrumentId[] = [TAIEX, TPEX_INDEX, TX_NEAR, NASDAQ]

/** Two rows of three in the 400 px popup; one row in a wide side panel. */
export const MAX_PINNED = 6

export class PinnedError extends Error {
  override readonly name = 'PinnedError'
}

/** Stored value → usable list: `null` means never customised; unknown ids are dropped. */
export function resolvePinned(stored: readonly string[] | null): InstrumentId[] {
  if (stored === null) return [...DEFAULT_PINNED]
  return [...new Set(stored)].filter(isInstrumentId).slice(0, MAX_PINNED)
}

export function pin(list: readonly InstrumentId[], id: InstrumentId): InstrumentId[] {
  if (list.includes(id)) return [...list]
  if (list.length >= MAX_PINNED) throw new PinnedError(`釘選最多 ${MAX_PINNED} 個`)
  return [...list, id]
}

/**
 * Pins `id` in front of the tile now at `before` (`list.length` = at the end): a watchlist row
 * dropped on the strip. An already pinned id moves there instead; a full strip throws.
 */
export function pinAt(
  list: readonly InstrumentId[],
  id: InstrumentId,
  before: number,
): InstrumentId[] {
  if (!list.includes(id) && list.length >= MAX_PINNED)
    throw new PinnedError(`釘選最多 ${MAX_PINNED} 個`)
  const target = list[before]
  if (target === id) return [...list]
  const rest = list.filter((item) => item !== id)
  rest.splice(target === undefined ? rest.length : rest.indexOf(target), 0, id)
  return rest
}

export function unpin(list: readonly InstrumentId[], id: InstrumentId): InstrumentId[] {
  return list.filter((item) => item !== id)
}

/** Moves the tile at `from` to `to` (drag and drop); out-of-range indices change nothing. */
export function movePinned(
  list: readonly InstrumentId[],
  from: number,
  to: number,
): InstrumentId[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length)
    return [...list]
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

/** Moves `id` one place left (`-1`) or right (`1`); at an edge it stays. */
export function shiftPinned(
  list: readonly InstrumentId[],
  id: InstrumentId,
  step: -1 | 1,
): InstrumentId[] {
  const from = list.indexOf(id)
  const to = from + step
  if (from < 0 || to < 0 || to >= list.length) return [...list]
  const next = [...list]
  next[from] = next[to]!
  next[to] = id
  return next
}
