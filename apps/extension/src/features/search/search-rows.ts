import { normalizeQuery, type DirectoryEntry } from '@tickside/core/domain/directory'
import type { StockGroup, StockGroupKind } from '@tickside/core/domain/stock-groups'

/**
 * The search list with Yahoo's concept, business-group and electronics-industry names mixed in
 * (DESIGN.md「搜尋」). Pure, and handed the names rather than importing them: the 201 names are
 * loaded when the search box is first focused (`InstrumentSearch.vue`), never in the first load.
 */

export type SearchRow =
  | { type: 'instrument'; entry: DirectoryEntry }
  | { type: 'group'; group: StockGroup }

/** At most this many groups, so a common word does not bury the instruments. */
export const GROUP_LIMIT = 4

const KINDS: readonly StockGroupKind[] = ['concept', 'conglomerate', 'electronics']

/** Case, width and spaces ignored, as the 類股 filter does. */
const fold = (text: string) => normalizeQuery(text).replace(/\s+/g, '')

/**
 * Groups whose name matches `query`: exact names, then names starting with it, then names
 * containing it (shorter first within each, so 台積電 comes before 台積電供應鏈). A one-character
 * query matches exact names only: 台 alone would list a dozen.
 */
export function matchGroups(
  names: Readonly<Record<StockGroupKind, readonly string[]>>,
  query: string,
  limit = GROUP_LIMIT,
): StockGroup[] {
  const q = fold(query)
  if (q === '') return []
  const ranked: { group: StockGroup; rank: number }[] = []
  for (const kind of KINDS) {
    for (const name of names[kind]) {
      const folded = fold(name)
      const rank =
        folded === q
          ? 0
          : q.length < 2
            ? -1
            : folded.startsWith(q)
              ? 1
              : folded.includes(q)
                ? 2
                : -1
      if (rank >= 0) ranked.push({ group: { kind, name }, rank })
    }
  }
  return ranked
    .toSorted((a, b) => a.rank - b.rank || a.group.name.length - b.group.name.length)
    .slice(0, limit)
    .map(({ group }) => group)
}

const instrument = (entry: DirectoryEntry): SearchRow => ({ type: 'instrument', entry })

const stripLeadingZeros = (code: string) => code.replace(/^0+(?=.)/, '')

/** An instrument the query names outright: its code or its whole name. */
function namesExactly(entry: DirectoryEntry, q: string): boolean {
  const code = entry.code.toUpperCase()
  return (
    code === q ||
    stripLeadingZeros(code) === stripLeadingZeros(q) ||
    normalizeQuery(entry.name) === q
  )
}

/**
 * Instruments in their ranked order with the matching groups after the ones the query names
 * outright: 台積電 opens the stock on Enter and lists the 台積電 concept and group right under it,
 * ahead of its warrants; AI人工 has no such instrument, so the concept comes first.
 */
export function searchRows(
  entries: readonly DirectoryEntry[],
  groups: readonly StockGroup[],
  query: string,
): SearchRow[] {
  const q = normalizeQuery(query)
  const split = entries.findIndex((entry) => !namesExactly(entry, q))
  const at = split < 0 ? entries.length : split
  return [
    ...entries.slice(0, at).map(instrument),
    ...groups.map((group): SearchRow => ({ type: 'group', group })),
    ...entries.slice(at).map(instrument),
  ]
}

/** A group row's value in the combobox: never an `InstrumentId` (no venue is called `group`). */
export const groupValue = (group: StockGroup) => `group:${group.kind}:${group.name}`

/** The group a combobox value names, or `null` for an instrument. */
export function groupOfValue(value: string): StockGroup | null {
  const match = /^group:([a-z]+):(.+)$/.exec(value)
  const kind = KINDS.find((k) => k === match?.[1])
  return match && kind ? { kind, name: match[2]! } : null
}
