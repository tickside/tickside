import {
  fetchTpexAttention,
  fetchTpexAttentionWarnings,
  fetchTpexDispositions,
} from '../data/sources/tpex/announcements'
import {
  fetchTwseAttention,
  fetchTwseAttentionWarnings,
  fetchTwseDispositions,
} from '../data/sources/twse/announcements'
import { taipeiDate, type HolidayCalendar } from '../domain/market'
import { previousTaiwanTradingDate } from '../domain/publication'
import type { AttentionNotice, AttentionWarning, Disposition } from '../domain/trading-notices'

export type NoticeMarket = 'tse' | 'otc'

export interface TradingNotices {
  /** The Taipei date the lists were asked for. */
  date: string
  /** Attention announcements of the previous trading day and of `date`. */
  attention: AttentionNotice[]
  /** Dispositions in force on `date` or announced to start later. */
  dispositions: Disposition[]
  /** The latest 注意累計 lists (one more attention brings a disposition), whatever their day. */
  warnings: AttentionWarning[]
  /**
   * Markets whose lists failed. Their securities carry no flag, which does not mean they have
   * none: say so rather than show them as clean.
   */
  failed: { market: NoticeMarket; reason: string }[]
}

/** How far ahead dispositions are asked for: one announced today starts the next trading day. */
const AHEAD_DAYS = 14

const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/**
 * Both exchanges' attention, disposition and 注意累計 lists for `now`: six small requests
 * (data-sources §14), one market failing does not hide the other. Feed the result to `tradingFlagsOn` for the flags
 * on a date.
 */
export async function fetchTradingNotices(
  now: Date,
  holidays?: HolidayCalendar,
  signal?: AbortSignal,
): Promise<TradingNotices> {
  const date = taipeiDate(now)
  const since = previousTaiwanTradingDate(date, holidays)
  const until = shift(date, AHEAD_DAYS)
  const market = async (
    loadAttention: typeof fetchTwseAttention,
    loadDispositions: typeof fetchTwseDispositions,
    loadWarnings: typeof fetchTwseAttentionWarnings,
  ) => {
    const [attention, dispositions, warnings] = await Promise.all([
      loadAttention(since, date, signal),
      loadDispositions(date, until, signal),
      loadWarnings(signal),
    ])
    return { attention, dispositions, warnings }
  }
  const results = await Promise.allSettled([
    market(fetchTwseAttention, fetchTwseDispositions, fetchTwseAttentionWarnings),
    market(fetchTpexAttention, fetchTpexDispositions, fetchTpexAttentionWarnings),
  ])
  // A cancelled fetch is not a market failing.
  signal?.throwIfAborted()
  const notices: TradingNotices = {
    date,
    attention: [],
    dispositions: [],
    warnings: [],
    failed: [],
  }
  results.forEach((result, index) => {
    const name: NoticeMarket = index === 0 ? 'tse' : 'otc'
    if (result.status === 'fulfilled') {
      notices.attention.push(...result.value.attention)
      notices.dispositions.push(...result.value.dispositions)
      notices.warnings.push(...result.value.warnings)
    } else {
      const reason = result.reason instanceof Error ? result.reason.message : String(result.reason)
      notices.failed.push({ market: name, reason })
    }
  })
  return notices
}
