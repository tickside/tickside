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
   * Each exchange's 注意累計 list: the day it counts to (`null` when it does not say, as TPEx's
   * empty list) or why it failed. The lists take no date, so this tells today's from yesterday's.
   */
  warningLists: { market: NoticeMarket; date: string | null; failed?: string }[]
  /**
   * Markets whose lists failed. Their securities carry no flag, which does not mean they have
   * none: say so rather than show them as clean.
   */
  failed: { market: NoticeMarket; reason: string }[]
}

const reasonOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason))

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
  ) => {
    const [attention, dispositions] = await Promise.all([
      loadAttention(since, date, signal),
      loadDispositions(date, until, signal),
    ])
    return { attention, dispositions }
  }
  const [twse, tpex, twseWarnings, tpexWarnings] = await Promise.allSettled([
    market(fetchTwseAttention, fetchTwseDispositions),
    market(fetchTpexAttention, fetchTpexDispositions),
    fetchTwseAttentionWarnings(signal),
    fetchTpexAttentionWarnings(signal),
  ])
  // A cancelled fetch is not a market failing.
  signal?.throwIfAborted()
  const notices: TradingNotices = {
    date,
    attention: [],
    dispositions: [],
    warnings: [],
    warningLists: [],
    failed: [],
  }
  for (const [name, result] of [
    ['tse', twse],
    ['otc', tpex],
  ] as const) {
    if (result.status === 'fulfilled') {
      notices.attention.push(...result.value.attention)
      notices.dispositions.push(...result.value.dispositions)
    } else {
      notices.failed.push({ market: name, reason: reasonOf(result.reason) })
    }
  }
  // The warning lists stand apart: one failing hides only its own flags, not the market's.
  for (const [name, result] of [
    ['tse', twseWarnings],
    ['otc', tpexWarnings],
  ] as const) {
    if (result.status === 'fulfilled') {
      notices.warnings.push(...result.value.warnings)
      notices.warningLists.push({ market: name, date: result.value.date })
    } else {
      notices.warningLists.push({ market: name, date: null, failed: reasonOf(result.reason) })
    }
  }
  return notices
}
