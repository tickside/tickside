import { findFeatures, type Found } from '@tickside/core/compute/stock-features/find'
import { revenueSeries } from '@tickside/core/compute/stock-features/history'
import type { MonthlyRevenue } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { targetOf, type FeatureTarget } from '@/features/stock-features/shown'
import { featureText, tagText, type FeatureText } from '@/features/stock-features/text'
import type { ChangesView } from '@/features/watchlist/changes'

/** How the one security on the page stands, as tags under its header (ADR 0027). */
export interface Tag extends Pick<FeatureText, 'title' | 'detail'> {
  /** The same feature keeps its key while its figures move, so its button is not made anew. */
  key: string
  /** The name alone. */
  text: string
  side: Found['side']
  family: string
  /** The day it is of, when not the latest session's. */
  date: string | null
  target: FeatureTarget
}

export interface TagsInput {
  id: InstrumentId
  /** Of this security alone, looking for `TAGS`. */
  view: ChangesView
  /** Newest first. */
  revenue: readonly MonthlyRevenue[]
  /** `YYYY-MM-DD`. */
  today: string
}

const tag = (found: Found, text: FeatureText, date: string | null): Tag => ({
  key: `${found.id}|${JSON.stringify(found.slots)}`,
  text: tagText(found),
  side: found.side,
  family: found.family,
  title: text.title,
  detail: text.detail,
  date,
  target: targetOf(found.family),
})

/** What began on the latest day first, then what still holds, each the most telling first. */
export function tagsOf({ id, view, revenue, today }: TagsInput): Tag[] {
  const rows = [...view.stocks, ...view.following].find((stock) => stock.id === id)?.rows ?? []
  const isNews = (row: (typeof rows)[number]) => row.found.isNew && !row.earlier
  const records = findFeatures({ revenue: revenueSeries(revenue, today) }, [
    { feature: 'revenue-record' },
  ])
  return [
    ...[...rows.filter(isNews), ...rows.filter((row) => !isNews(row))].map((row) =>
      tag(row.found, row, row.date),
    ),
    ...records.map((found) => tag(found, featureText(found, { revenue }), null)),
  ]
}

/** One of each family, as 「外資大買」 beside 「外資連買」 only takes room. */
export const onePerFamily = (tags: readonly Tag[]): Tag[] =>
  tags.filter((one, i) => tags.findIndex(({ family }) => family === one.family) === i)

const SIDES = [
  { side: 'up', title: '偏多' },
  { side: 'down', title: '偏空' },
  { side: 'none', title: '中性' },
] as const

/** Side by side, never added up: that they disagree is worth knowing. */
export const bySide = (tags: readonly Tag[]) =>
  SIDES.map(({ side, title }) => ({ title, tags: tags.filter((one) => one.side === side) })).filter(
    (group) => group.tags.length > 0,
  )
