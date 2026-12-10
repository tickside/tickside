import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { tradingFlagsOn, type TradingFlags } from '@tickside/core/compute/trading-flags'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { zonedClock, type HolidayCalendar } from '@tickside/core/domain/market'
import { isTaiwanTradingDate, PUBLISHED_BY } from '@tickside/core/domain/publication'
import type { NoticeMarket, TradingNotices } from '@tickside/core/services/trading-notices'

import { useMarketCalendars } from './calendars'

/** Until today's lists appear after `PUBLISHED_BY.notices`, ask again at this pace. */
const AWAIT_PUBLICATION_MS = 30 * 60_000
/** A market whose list failed is asked again at this pace (and a restored copy is stale). */
const RETRY_FAILED_MS = 5 * 60_000
const DAY_MS = 24 * 60 * 60_000

export const noticeKeys = {
  /**
   * Persisted (queries/persistence.ts): bump the version when `TradingNotices` changes shape.
   * `phase` splits the day at the publication time, so the lists are fetched once before it and
   * once after, whatever stays open across it.
   */
  day: (date: string, phase: NoticePhase) => ['notices', 1, date, phase] as const,
}

export type NoticePhase = 'before' | 'after'

/**
 * The Taipei date, whether it is a trading day, and whether today's announcements should be out
 * (always `after` on a closed day, which announces nothing).
 */
export function noticePhase(
  now: Date,
  holidays?: HolidayCalendar,
): { date: string; trading: boolean; phase: NoticePhase } {
  const { date, minutes } = zonedClock(now, 'Asia/Taipei')
  const trading = isTaiwanTradingDate(date, holidays)
  return { date, trading, phase: trading && minutes < PUBLISHED_BY.notices ? 'before' : 'after' }
}

/**
 * How soon to ask again: soon while a market's list failed; every half hour on a trading
 * evening until both lists show today's announcements; otherwise not until the key changes.
 */
export function noticeRefetchMs(
  notices: TradingNotices | undefined,
  when: { trading: boolean; phase: NoticePhase },
): number | false {
  if (!notices) return false
  if (notices.failed.length > 0) return RETRY_FAILED_MS
  if (when.trading && when.phase === 'after' && !hasTodaysNotices(notices)) {
    return AWAIT_PUBLICATION_MS
  }
  return false
}

/**
 * Whether both markets list something announced on `notices.date` (a failed market has not).
 * Until then, on a trading evening, the lists are asked for again: on a day either exchange
 * announces nothing at all, that means asking every half hour until midnight.
 */
export function hasTodaysNotices(notices: TradingNotices): boolean {
  const announcedToday = (market: NoticeMarket) =>
    [...notices.attention, ...notices.dispositions].some(
      (n) => n.announced === notices.date && venueOf(n.id) === market,
    )
  const failed = new Set(notices.failed.map((f) => f.market))
  return (['tse', 'otc'] as const).every((m) => !failed.has(m) && announcedToday(m))
}

const isTaiwanSecurity = (id: InstrumentId) =>
  (venueOf(id) === 'tse' || venueOf(id) === 'otc') && !isIndex(id)

/**
 * 注意、處置 flags for the securities on screen: both exchanges' lists (four small requests),
 * fetched only while `ids` holds a Taiwan security, once per day before the publication time and
 * again after it. `flagsOf(id)` is `undefined` for a security with neither flag;
 * `unavailable` names the markets whose lists failed, whose securities then show nothing.
 */
export function useTradingFlags(ids: MaybeRefOrGetter<readonly InstrumentId[]>) {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const when = computed(() => noticePhase(now.value, calendars.value.tse))
  // The previous trading day, which the attention range starts at, needs the holidays: wait for
  // the TWSE schedule (never empty once loaded) rather than persist a list cut short after a
  // long weekend.
  const enabled = computed(
    () => calendars.value.tse.size > 0 && toValue(ids).some(isTaiwanSecurity),
  )

  const query = useQuery({
    queryKey: computed(() => noticeKeys.day(when.value.date, when.value.phase)),
    // Loaded on first use: the parsers and schemas stay out of the first-paint chunk.
    queryFn: async ({ signal }) => {
      const { fetchTradingNotices } = await import('@tickside/core/services/trading-notices')
      return fetchTradingNotices(new Date(), calendars.value.tse, signal)
    },
    enabled,
    staleTime: (q) => (q.state.data?.failed.length ? RETRY_FAILED_MS : DAY_MS),
    // A function, re-evaluated after every fetch; the clock's part (the phase) is in the key.
    refetchInterval: (q) => noticeRefetchMs(q.state.data, when.value),
  })

  const flags = computed(() => {
    const notices = query.data.value
    return notices ? tradingFlagsOn(notices, notices.date, calendars.value.tse) : null
  })

  return {
    flagsOf: computed(
      () =>
        (id: InstrumentId): TradingFlags | undefined =>
          flags.value?.get(id),
    ),
    unavailable: computed(() => query.data.value?.failed.map((f) => f.market) ?? []),
    /** The lists could not be fetched and no earlier copy is shown (a failed refetch keeps it). */
    isError: computed(() => query.isError.value && query.data.value === undefined),
  }
}
