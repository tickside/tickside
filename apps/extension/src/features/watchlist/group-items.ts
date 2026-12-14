import {
  displayLabel,
  looksLikeTicker,
  normalizeQuery,
  type CodeListMatch,
  type DirectoryEntry,
} from '@tickside/core/domain/directory'
import {
  isIndex,
  parseInstrumentId,
  venueOf,
  type InstrumentId,
  type Venue,
} from '@tickside/core/domain/instrument'
import { MARKETS } from '@tickside/core/domain/market'

/**
 * The group management page's rules, kept free of Vue so they can be tested on their own: which
 * rows a click or a key selects, what a nudge or a re-sort does to the order, where focus goes
 * after rows leave, and what a pasted list would add.
 */

// ---------------------------------------------------------------------------------------------
// Selection

export interface Selection {
  readonly ids: ReadonlySet<InstrumentId>
  /** Where a Shift-click range starts: the last row clicked or toggled. */
  readonly anchor: InstrumentId | null
}

export const NO_SELECTION: Selection = { ids: new Set(), anchor: null }

export function toggleOne(selection: Selection, id: InstrumentId): Selection {
  const ids = new Set(selection.ids)
  if (ids.has(id)) ids.delete(id)
  else ids.add(id)
  return { ids, anchor: id }
}

/**
 * Shift-click: every row from the anchor to `id` (inclusive) takes the state the clicked row is
 * switching to, so a Shift-click on a selected row clears the range again. Without an anchor still
 * in the group it is a plain toggle.
 */
export function selectRange(
  selection: Selection,
  items: readonly InstrumentId[],
  id: InstrumentId,
): Selection {
  const from = selection.anchor === null ? -1 : items.indexOf(selection.anchor)
  const to = items.indexOf(id)
  if (from < 0 || to < 0) return toggleOne(selection, id)
  const select = !selection.ids.has(id)
  const ids = new Set(selection.ids)
  for (const each of items.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    if (select) ids.add(each)
    else ids.delete(each)
  }
  return { ids, anchor: id }
}

/**
 * Shift+↑/↓: the row moved onto joins the selection, together with the row left behind. It only
 * adds; Space takes a row out again.
 */
export function extendTo(selection: Selection, from: InstrumentId, to: InstrumentId): Selection {
  const ids = new Set(selection.ids)
  ids.add(from)
  ids.add(to)
  return { ids, anchor: selection.anchor ?? from }
}

export function selectAll(items: readonly InstrumentId[]): Selection {
  return { ids: new Set(items), anchor: items[0] ?? null }
}

/** Drops ids no longer in the group (removed, moved away, synced from another computer). */
export function pruneSelection(selection: Selection, items: readonly InstrumentId[]): Selection {
  const present = new Set(items)
  if ([...selection.ids].every((id) => present.has(id)) && isPresent(selection.anchor, present)) {
    return selection
  }
  return {
    ids: new Set([...selection.ids].filter((id) => present.has(id))),
    anchor: isPresent(selection.anchor, present) ? selection.anchor : null,
  }
}

const isPresent = (id: InstrumentId | null, present: ReadonlySet<InstrumentId>) =>
  id === null || present.has(id)

/** The selected ids in the group's order. */
export function selectedInOrder(
  selection: Selection,
  items: readonly InstrumentId[],
): InstrumentId[] {
  return items.filter((id) => selection.ids.has(id))
}

/**
 * What an action started from a row works on: the whole selection when the row is part of it,
 * otherwise that row alone (dragging, the row's buttons and menu, and keys all follow this).
 */
export function targetsOf(
  selection: Selection,
  items: readonly InstrumentId[],
  id: InstrumentId,
): InstrumentId[] {
  return selection.ids.has(id) ? selectedInOrder(selection, items) : [id]
}

// ---------------------------------------------------------------------------------------------
// Order

/**
 * Alt+↑/↓ with several rows: each moving row swaps with the row just past it, as editors move
 * several selected lines. A block already at the edge stays, and blocks keep their gaps, so
 * repeating the key walks the whole selection one step at a time.
 */
export function nudge(
  items: readonly InstrumentId[],
  moving: ReadonlySet<InstrumentId>,
  step: -1 | 1,
): InstrumentId[] {
  const next = [...items]
  const indices = next.flatMap((id, index) => (moving.has(id) ? [index] : []))
  if (step === 1) indices.reverse()
  for (const index of indices) {
    const neighbour = index + step
    if (neighbour < 0 || neighbour >= next.length || moving.has(next[neighbour]!)) continue
    ;[next[index], next[neighbour]] = [next[neighbour]!, next[index]!]
  }
  return next
}

export type SortKey = 'code' | 'name' | 'market'

export const SORT_LABEL: Record<SortKey, string> = {
  code: '代號',
  name: '名稱',
  market: '市場',
}

const codeCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
// Stroke order (zh-Hant's default), as the sector and group lists sort.
const nameCollator = new Intl.Collator('zh-Hant-TW', { sensitivity: 'base', numeric: true })
const VENUE_ORDER: readonly Venue[] = ['tse', 'otc', 'fut', 'us']

export const codeOf = (id: InstrumentId): string => parseInstrumentId(id).code

/**
 * The group re-sorted once, to be stored as its fixed order. By market keeps the existing order
 * inside each market (a stable sort), so it groups without scrambling what was arranged by hand.
 * Names fall back to the code when the name is not known.
 */
export function sortedOrder(
  items: readonly InstrumentId[],
  key: SortKey,
  nameOf: (id: InstrumentId) => string,
): InstrumentId[] {
  const compare: Record<SortKey, (a: InstrumentId, b: InstrumentId) => number> = {
    code: (a, b) => codeCollator.compare(codeOf(a), codeOf(b)),
    name: (a, b) => nameCollator.compare(nameOf(a) || codeOf(a), nameOf(b) || codeOf(b)),
    market: (a, b) => VENUE_ORDER.indexOf(venueOf(a)) - VENUE_ORDER.indexOf(venueOf(b)),
  }
  return items.toSorted(compare[key])
}

/**
 * Where focus lands once `removed` leave the list: the first remaining row after the focused
 * one, else the last remaining row before it; `null` when nothing is left.
 */
export function focusAfterRemoval(
  items: readonly InstrumentId[],
  removed: ReadonlySet<InstrumentId>,
  focused: InstrumentId | null,
): InstrumentId | null {
  const start = focused === null ? 0 : Math.max(items.indexOf(focused), 0)
  const after = items.slice(start).find((id) => !removed.has(id))
  if (after !== undefined) return after
  return items.slice(0, start).findLast((id) => !removed.has(id)) ?? null
}

// ---------------------------------------------------------------------------------------------
// Rows and text

export interface ItemLabel {
  /** The code column: the ticker, or 指數 / 近月 where the raw code means nothing to a reader. */
  code: string
  /** Empty when only the code is known (a US stock that has never been quoted here). */
  name: string
  market: string
}

/** How a row names an instrument without a quote: the same `displayLabel` the watchlist uses. */
export function itemLabel(id: InstrumentId, sourceName?: string): ItemLabel {
  const { name, code } = displayLabel(id, sourceName)
  // 加權 and 櫃買 are not listed on an exchange: their venue is only where the quote comes from.
  const venue = venueOf(id)
  const market = isIndex(id) && venue !== 'us' ? '台股' : MARKETS[venue].label
  return { code, name: name === code ? '' : name, market }
}

/** One code per line, in the group's order: the text the paste box reads back. */
export function codesText(ids: readonly InstrumentId[]): string {
  return ids.map(codeOf).join('\n')
}

/** "台積電" for one row, "3 檔" for more: how toasts and menus name what they act on. */
export function countLabel(ids: readonly InstrumentId[], nameOf: (id: InstrumentId) => string) {
  return ids.length === 1 ? nameOf(ids[0]!) || codeOf(ids[0]!) : `${ids.length} 檔`
}

// ---------------------------------------------------------------------------------------------
// Pasted codes

/** A US ticker lookup: the exact match, `null` when there is none, failed, or still asking. */
export type UsLookup = DirectoryEntry | null | 'failed' | 'pending'

/** Tokens the local list did not know that could still be a US ticker (the list has none). */
export function usCandidates(unknown: readonly string[]): string[] {
  return [...new Set(unknown.map(normalizeQuery).filter(looksLikeTicker))]
}

export interface ImportPreview {
  /** Everything recognised, in paste order (US tickers after the rest), each once. */
  rows: { entry: DirectoryEntry; present: boolean }[]
  /** What adding would append. */
  fresh: InstrumentId[]
  unknown: string[]
  /** Of `unknown`, the latin tokens whose US lookup failed (so "unknown" may be wrong). */
  failed: string[]
  /** US tickers still being looked up. */
  pending: string[]
}

export function importPreview(
  match: CodeListMatch,
  groupItems: readonly InstrumentId[],
  usLookups: ReadonlyMap<string, UsLookup>,
): ImportPreview {
  const present = new Set(groupItems)
  const seen = new Set<InstrumentId>()
  const rows: ImportPreview['rows'] = []
  const push = (entry: DirectoryEntry) => {
    if (seen.has(entry.id)) return
    seen.add(entry.id)
    rows.push({ entry, present: present.has(entry.id) })
  }
  match.entries.forEach(push)
  const unknown: string[] = []
  const failed: string[] = []
  const pending: string[] = []
  for (const token of match.unknown) {
    const ticker = normalizeQuery(token)
    // Latin tokens the caller did not look up (past its cap) count as unknown, not pending.
    const lookup = looksLikeTicker(ticker) ? (usLookups.get(ticker) ?? null) : null
    if (lookup === 'failed') {
      unknown.push(token)
      failed.push(token)
    } else if (lookup === 'pending') pending.push(token)
    else if (lookup) push(lookup)
    else unknown.push(token)
  }
  return {
    rows,
    fresh: rows.filter((row) => !row.present).map((row) => row.entry.id),
    unknown,
    failed,
    pending,
  }
}

/** The one US result that is exactly the typed ticker (search returns prefixes and lookalikes). */
export function exactUsMatch(
  ticker: string,
  results: readonly DirectoryEntry[],
): DirectoryEntry | null {
  return results.find((entry) => venueOf(entry.id) === 'us' && entry.code === ticker) ?? null
}

// ---------------------------------------------------------------------------------------------
// Dragging

/** How close to the list's visible top or bottom edge a drag starts scrolling, in px. */
export const EDGE_ZONE = 48
const MAX_SPEED = 20

/**
 * Pixels per frame to scroll while a drag is at `y` (viewport px) and the list shows between
 * `top` and `bottom`: negative up, positive down, 0 away from the edges. Faster the deeper into
 * the zone, and at full speed past the edge (over the sticky toolbar, below the panel).
 */
export function edgeScrollSpeed(y: number, top: number, bottom: number): number {
  const zone = Math.min(EDGE_ZONE, (bottom - top) / 4)
  if (zone <= 0) return 0
  const depth = y < top + zone ? top + zone - y : y > bottom - zone ? y - (bottom - zone) : 0
  const speed = Math.ceil((Math.min(depth, zone) / zone) * MAX_SPEED)
  return y < top + zone ? -speed : speed
}
