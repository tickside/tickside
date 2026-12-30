import type { InstrumentId } from './instrument'
import { isTaiwanSecurity } from './market-day'

/** Whether a headline feed exists for this instrument: Taiwan securities only for now. */
export const hasNewsFeed = (id: InstrumentId): boolean => isTaiwanSecurity(id)

export interface NewsItem {
  title: string
  url: string
  /** Epoch ms. */
  publishedAt: number
  /** First lines of the article as plain text; may be empty. */
  summary: string
}
