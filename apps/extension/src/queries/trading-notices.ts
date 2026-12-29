import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { tradingFlagsOn, type TradingFlags } from '@tickside/core/compute/trading-flags'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { zonedClock, type HolidayCalendar } from '@tickside/core/domain/market'
import { isTaiwanTradingDate, PUBLISHED_BY } from '@tickside/core/domain/publication'
import { background } from '@tickside/core/data/http/rate-limiter'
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
  day: (date: string, phase: NoticePhase) => ['notices', 4, date, phase] as const,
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

/** Whether a market's lists, or a 注意累計 list on its own, failed: those are asked again soon. */
export const anyListFailed = (notices: TradingNotices) =>
  notices.failed.length > 0 || notices.warningLists.some((list) => list.failed !== undefined)

/**
 * How soon to ask again: soon while a list failed; every half hour while rows of one could not be
 * read (ADR 0022: an odd row may last the whole disposition, so not as often as a failure), and
 * on a trading evening until both markets show today's announcements and both 注意累計 lists
 * count to today; otherwise not until the key changes.
 */
export function noticeRefetchMs(
  notices: TradingNotices | undefined,
  when: { trading: boolean; phase: NoticePhase },
): number | false {
  if (!notices) return false
  if (anyListFailed(notices)) return RETRY_FAILED_MS
  if (notices.unread.length > 0) return AWAIT_PUBLICATION_MS
  if (
    when.trading &&
    when.phase === 'after' &&
    !(hasTodaysNotices(notices) && hasTodaysWarningLists(notices))
  ) {
    return AWAIT_PUBLICATION_MS
  }
  return false
}

/**
 * Whether both exchanges' 注意累計 lists count to `notices.date`. Neither list takes a date, so
 * until then the one fetched is yesterday's. TPEx's empty list carries no date (`null`): like a
 * day with no announcements, that means asking every half hour until midnight.
 */
export function hasTodaysWarningLists(notices: TradingNotices): boolean {
  return (['tse', 'otc'] as const).every((market) =>
    notices.warningLists.some(
      (list) => list.market === market && list.failed === undefined && list.date === notices.date,
    ),
  )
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
 * 注意、處置 flags for the securities on screen: both exchanges' attention, disposition and
 * 注意累計 lists (six small requests),
 * fetched only while `ids` holds a Taiwan security, once per day before the publication time and
 * again after it. `flagsOf(id)` is `undefined` for a security with neither flag;
 * `unavailable` names the markets whose lists failed, whose securities then show nothing;
 * `warningsUnavailable` those whose 注意累計 list alone failed.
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
      return fetchTradingNotices(
        new Date(),
        calendars.value.tse,
        // A tag on a row: not worth holding up what a page waits for (選股's first download).
        background(signal),
      )
    },
    enabled,
    staleTime: (q) => (q.state.data && anyListFailed(q.state.data) ? RETRY_FAILED_MS : DAY_MS),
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
    /** Markets whose 注意累計 list alone failed: their attention and dispositions still show. */
    warningsUnavailable: computed(
      () =>
        query.data.value?.warningLists.flatMap((list) =>
          list.failed === undefined ? [] : [list.market],
        ) ?? [],
    ),
    /** Rows of the lists that could not be read (ADR 0022); the rest of each list shows. */
    unread: computed(() => query.data.value?.unread ?? []),
    /** The lists could not be fetched and no earlier copy is shown (a failed refetch keeps it). */
    isError: computed(() => query.isError.value && query.data.value === undefined),
  }
}
