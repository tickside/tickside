import { isIndex, venueOf, type InstrumentId } from './instrument'

/** Whether a headline feed exists for this instrument: Taiwan securities only for now. */
export function hasNewsFeed(id: InstrumentId): boolean {
  const venue = venueOf(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id)
}

export interface NewsItem {
  title: string
  url: string
  /** Epoch ms. */
  publishedAt: number
  /** First lines of the article as plain text; may be empty. */
  summary: string
}
