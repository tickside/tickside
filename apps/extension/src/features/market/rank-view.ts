import type { HolidayCalendar } from '@tickside/core/domain/market'
import { taipeiDate } from '@tickside/core/domain/market'
import type { StockGroup } from '@tickside/core/domain/stock-groups'
import type { CmoneyGroup, CmoneyGroupKind } from '@/queries/cmoney-groups'
import type { ConceptRanking, GroupChange } from '@/queries/concept-ranking'
import { lastClosedSession, monthDay, tradingFiguresLive } from '@/queries/session-dates'

/**
 * Display rules for 類股's group rankings (DESIGN.md「類股」): Yahoo's concepts ranked by the
 * members' equal-weighted change, and CMoney's groups ranked by their own index. Pure, so the
 * ordering, ranks, gaps and date labels are tested.
 */

export interface RankSort {
  /** `name`, or one of the list's number columns. */
  column: string
  direction: 'asc' | 'desc'
}

export const NAME_COLUMN = 'name'

/** A new number column starts strongest first, the name column in stroke order; again flips. */
export function nextRankSort(current: RankSort, column: string): RankSort {
  if (current.column === column) {
    return { column, direction: current.direction === 'desc' ? 'asc' : 'desc' }
  }
  return { column, direction: column === NAME_COLUMN ? 'asc' : 'desc' }
}

/** The stored sort when it names a column this list has, else `fallback`. */
export function rankSortOf(
  stored: { column: string; direction: string } | null | undefined,
  columns: readonly string[],
  fallback: RankSort,
): RankSort {
  if (!stored) return fallback
  const known = stored.column === NAME_COLUMN || columns.includes(stored.column)
  if (!known || (stored.direction !== 'asc' && stored.direction !== 'desc')) return fallback
  return { column: stored.column, direction: stored.direction }
}

export interface RankItem {
  key: string
  name: string
  values: Readonly<Record<string, number | null>>
  /** Not in the answer at all (a failed request): no figure, which is not a figure of zero. */
  missing?: boolean
  /** The figures have not arrived yet (the list is still loading). */
  pending?: boolean
}

export interface RankedRow<T extends RankItem = RankItem> {
  item: T
  /** Place by `rankColumn`, strongest 1, ties sharing a place; `null` without a figure. */
  rank: number | null
}

// Stroke order for Chinese (the usual index order in Taiwan): names starting with a digit come
// first (3D感測, 5G), Latin ones last. Yahoo's own order follows nothing a reader can predict.
const collator = new Intl.Collator('zh-Hant-TW', { sensitivity: 'base', numeric: true })
export const compareNames = (a: string, b: string) => collator.compare(a, b)

const normalize = (text: string) => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '')

/** Whether `name` contains `filter`, case, width and spaces ignored; an empty filter matches all. */
export function matchesName(name: string, filter: string): boolean {
  const needle = normalize(filter)
  return needle === '' || normalize(name).includes(needle)
}

/**
 * `items` in display order with their places. A number column sorts the items that have a figure
 * by it, then those without one (nothing traded yet, a new group) and last the missing ones, both
 * by name, whichever the direction: a gap is never read as the weakest. Places always count from
 * the strongest by `rankColumn`, so sorting weakest first shows 101, 100…
 */
export function rankItems<T extends RankItem>(
  items: readonly T[],
  sort: RankSort,
  rankColumn: string,
): RankedRow<T>[] {
  const figure = (item: T, column: string) => (item.missing ? null : (item.values[column] ?? null))
  const ranked = items.flatMap((item) => {
    const value = figure(item, rankColumn)
    return value === null ? [] : [value]
  })
  const rankOf = (item: T) => {
    const value = figure(item, rankColumn)
    return value === null ? null : 1 + ranked.filter((other) => other > value).length
  }
  const byName = (a: T, b: T) => compareNames(a.name, b.name)
  const sign = sort.direction === 'desc' ? -1 : 1
  let ordered: T[]
  if (sort.column === NAME_COLUMN) {
    ordered = items.toSorted((a, b) => sign * byName(a, b))
  } else {
    const tier = (item: T) => (item.missing ? 2 : figure(item, sort.column) === null ? 1 : 0)
    ordered = items.toSorted((a, b) => {
      const t = tier(a) - tier(b)
      if (t !== 0) return t
      if (tier(a) > 0) return byName(a, b)
      return sign * (figure(a, sort.column)! - figure(b, sort.column)!) || byName(a, b)
    })
  }
  return ordered.map((item) => ({ item, rank: rankOf(item) }))
}

/** Half-widths of the diverging bars: the largest move in `column` fills its side. */
export function barWidths(rows: readonly RankedRow[], column: string): Map<string, string> {
  const values = rows.flatMap((r) => {
    const v = r.item.missing ? null : (r.item.values[column] ?? null)
    return v === null ? [] : [[r.item.key, v] as const]
  })
  const scale = Math.max(0.005, ...values.map(([, v]) => Math.abs(v)))
  return new Map(values.map(([key, v]) => [key, `${(Math.abs(v) / scale) * 50}%`]))
}

// ── Yahoo's concepts ────────────────────────────────────────────────────────────────────────

export const CONCEPT_COLUMNS = ['day', 'month'] as const
export const CONCEPT_DEFAULT_SORT: RankSort = { column: 'day', direction: 'desc' }

export interface ConceptItem extends RankItem {
  group: StockGroup
}

const conceptItem = (group: StockGroup, change: GroupChange | undefined): ConceptItem => ({
  key: group.name,
  name: group.name,
  group,
  values: { day: change?.changeRatio ?? null, month: change?.monthChangeRatio ?? null },
  missing: change === undefined,
})

/**
 * The concept list to show. With the ranking, every known concept (any it did not report, last
 * and marked missing), filtered by name with its place kept. While it loads: the matching names
 * when filtering, else Yahoo's five best today in the today-strongest order only (the one order
 * they answer); `pending` counts the concepts still to come.
 */
export function conceptRows(input: {
  names: readonly StockGroup[]
  ranking: ConceptRanking | undefined
  top: readonly GroupChange[] | undefined
  sort: RankSort
  filter: string
}): { rows: RankedRow<ConceptItem>[]; pending: number | null } {
  const { names, ranking, top, sort, filter } = input
  const rankColumn = sort.column === NAME_COLUMN ? 'day' : sort.column
  if (ranking) {
    const byName = new Map(ranking.concepts.map((c) => [c.group.name, c]))
    const rows = rankItems(
      names.map((group) => conceptItem(group, byName.get(group.name))),
      sort,
      rankColumn,
    )
    return { rows: rows.filter((r) => matchesName(r.item.name, filter)), pending: null }
  }
  const best = (top ?? []).filter((c) => names.some((n) => n.name === c.group.name))
  const known = new Map(best.map((c) => [c.group.name, c]))
  const loading = (group: StockGroup): ConceptItem => {
    const change = known.get(group.name)
    return {
      key: group.name,
      name: group.name,
      group,
      values: { day: change?.changeRatio ?? null, month: null },
      pending: true,
    }
  }
  if (filter.trim() !== '') {
    const rows = names
      .filter((g) => matchesName(g.name, filter))
      .toSorted((a, b) => compareNames(a.name, b.name))
      .map((group) => ({ item: loading(group), rank: null }))
    return { rows, pending: names.length }
  }
  const strongestToday = sort.column === 'day' && sort.direction === 'desc'
  const rows = strongestToday
    ? rankItems(
        best.map((c) => loading(c.group)),
        sort,
        'day',
      )
    : []
  return { rows, pending: names.length - rows.length }
}

/**
 * When the ranking's figures stand: the time when fetched while Taiwan stocks traded (with the
 * date when not today), else the session they describe, `12/11 收盤`; before the open too, as
 * nothing has traded yet.
 */
export function rankingStamp(updatedAt: number, now: Date, holidays?: HolidayCalendar): string {
  const at = new Date(updatedAt)
  if (!tradingFiguresLive(at, holidays)) return `${monthDay(lastClosedSession(at, holidays))} 收盤`
  const time = TIME.format(at)
  const day = taipeiDate(at)
  return day === taipeiDate(now) ? time : `${monthDay(day)} ${time}`
}

const TIME = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// ── CMoney's groups ─────────────────────────────────────────────────────────────────────────

export const CMONEY_COLUMNS = ['day', 'week', 'month'] as const
export const CMONEY_DEFAULT_SORT: RankSort = { column: 'day', direction: 'desc' }
export const CMONEY_KINDS: readonly { id: CmoneyGroupKind; label: string; hint: string }[] = [
  {
    id: 'concept',
    label: '概念',
    hint: 'CMoney 的概念股，比 Yahoo 的概念分得細（CoWoS、矽光子、重電…）',
  },
  {
    id: 'industry',
    label: '細產業',
    hint: 'CMoney 的細產業，依上中下游分得比證交所的類股細（電子上游-ABF…）',
  },
  { id: 'conglomerate', label: '集團', hint: 'CMoney 的集團股；集團沒有族群指數' },
]

export const cmoneyKindOf = (stored: string | null | undefined): CmoneyGroupKind =>
  CMONEY_KINDS.find((k) => k.id === stored)?.id ?? 'concept'

export interface CmoneyItem extends RankItem {
  group: CmoneyGroup
}

/** One family's groups, as rank items by their index's day, week and month change. */
export function cmoneyItems(groups: readonly CmoneyGroup[], kind: CmoneyGroupKind): CmoneyItem[] {
  return groups
    .filter((g) => g.kind === kind)
    .map((group) => ({
      key: group.id,
      name: group.name,
      group,
      values: {
        day: group.change?.day ?? null,
        week: group.change?.week ?? null,
        month: group.change?.month ?? null,
      },
    }))
}

/**
 * An industry's name split for a narrow row: the industry itself first, its place in the chain
 * after (`電子上游-IC-設計` → `IC-設計` and `電子上游`). Names without a chain stay whole.
 */
export function industryName(name: string): { main: string; chain: string } {
  const cut = name.indexOf('-')
  if (cut <= 0 || cut === name.length - 1) return { main: name, chain: '' }
  return { main: name.slice(cut + 1), chain: name.slice(0, cut) }
}

/**
 * The session CMoney's figures describe, `12/14 收盤`, and whether a newer session's figures are
 * still to come (`behind`: after a close, before CMoney switches; says which).
 */
export function cmoneyDateLabel(
  date: string | null,
  now: Date,
  holidays?: HolidayCalendar,
): { text: string; behind: string | null } {
  if (date === null) return { text: '日期無法確定', behind: null }
  const last = lastClosedSession(now, holidays)
  const text = `${monthDay(date)} 收盤`
  if (date >= last) return { text, behind: null }
  return {
    text,
    behind: last === taipeiDate(now) ? '今天的還沒更新' : `${monthDay(last)} 的還沒更新`,
  }
}
