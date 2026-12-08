import { useQuery } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, ref, toValue, watchEffect, type MaybeRefOrGetter } from 'vue'

import { fetchMisAfterHoursOddLots, fetchMisOddLots } from '@tickside/core/data/sources/mis/odd-lot'
import { venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  MARKETS,
  marketPhase,
  taipeiDate,
  zonedClock,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import type { OddLotAfterHours } from '@tickside/core/domain/odd-lot'

import { useMarketCalendars } from './calendars'
import { usePollWhileOpen } from './poll'

export { hasOddLots } from '@tickside/core/services/odd-lot'

// The two sessions are separate queries on core's data/ functions rather than one
// `services/odd-lot` call: they refresh on different clocks (the intraday book while the market
// trades, the after-hours auction once after 14:30), and each section's ErrorState needs the
// original SourceError to name the source (same reasoning as the chips queries, frontend.md).

/**
 * The intraday odd-lot session matches about once a minute (data-sources §1.1), so polling at
 * half that keeps the screen within half a minute of the last match without outpacing it.
 */
const INTRADAY_POLL_MS = 30_000

/** 盤中零股: last match and five levels (shares), refreshed while the stock market trades. */
export function useOddLotIntraday(id: MaybeRefOrGetter<InstrumentId>) {
  return useQuery({
    queryKey: computed(() => ['odd-lot', toValue(id)] as const),
    queryFn: async ({ queryKey: [, key], signal }) =>
      (await fetchMisOddLots([key], signal))[key] ?? null,
    staleTime: INTRADAY_POLL_MS,
    refetchInterval: usePollWhileOpen(INTRADAY_POLL_MS, () => [venueOf(toValue(id))]),
  })
}

/** The after-hours auction is a single match at 14:30 Taipei time. */
const AUCTION_MINUTES = 14 * 60 + 30
/** A minute's grace before asking for today's result. */
const AUCTION_DUE_MINUTES = AUCTION_MINUTES + 1
/** Until when to keep asking if MIS still shows an earlier day's result. */
const AUCTION_WAIT_UNTIL_MINUTES = 15 * 60 + 30
const AUCTION_RETRY_MS = 60_000
const AUCTION_STALE_MS = 30 * 60_000

export interface AuctionPlan {
  /** Today in Taipei, `YYYY-MM-DD`. */
  today: string
  /** Whether today is a Taiwan trading day (not a weekend or holiday). */
  tradingDay: boolean
  /** Whether today's auction has happened (trading day, 14:31 or later). */
  due: boolean
  /** Due, and still early enough that a missing result is worth asking for again. */
  waiting: boolean
  /**
   * Changes when a newer auction becomes due: part of the query key, so the result is fetched
   * once per slot and again right after 14:30, even on a page left open.
   */
  slot: string
}

/** Which after-hours auction the screen should be showing at `now`. */
export function auctionPlan(now: Date, holidays?: HolidayCalendar): AuctionPlan {
  const { minutes } = zonedClock(now, MARKETS.tse.timeZone)
  const today = taipeiDate(now)
  const tradingDay = marketPhase(MARKETS.tse, now, holidays).label !== '休市'
  const due = tradingDay && minutes >= AUCTION_DUE_MINUTES
  return {
    today,
    tradingDay,
    due,
    waiting: due && minutes < AUCTION_WAIT_UNTIL_MINUTES,
    slot: due ? today : `${today}-before`,
  }
}

/** Whether `auction` is today's result (by its Taipei date). */
export function isTodaysAuction(plan: AuctionPlan, auction: OddLotAfterHours | null): boolean {
  return auction !== null && taipeiDate(new Date(auction.time)) === plan.today
}

/** Today's auction is due but the source still has an earlier one (or none): ask again soon. */
export function awaitingAuction(plan: AuctionPlan, auction: OddLotAfterHours | null): boolean {
  return plan.waiting && !isTodaysAuction(plan, auction)
}

/**
 * 盤後零股: the latest after-hours auction. Fetched once per {@link AuctionPlan.slot}; between
 * 14:31 and 15:30 on a trading day it is asked for again every minute until today's result
 * appears. The interval is a reactive value, not a function (poll.ts explains why).
 */
export function useOddLotAfterHours(id: MaybeRefOrGetter<InstrumentId>) {
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const plan = computed(() => auctionPlan(now.value, calendars.value[venueOf(toValue(id))]))
  const retrying = ref(false)
  const query = useQuery({
    queryKey: computed(() => ['odd-lot-after', toValue(id), plan.value.slot] as const),
    queryFn: async ({ queryKey: [, key], signal }) =>
      (await fetchMisAfterHoursOddLots([key], signal))[key] ?? null,
    staleTime: AUCTION_STALE_MS,
    // A new slot keeps the earlier auction on screen (it is dated) until the new answer arrives;
    // another instrument's never carries over.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === toValue(id) ? previous : undefined,
    refetchInterval: computed(() => (retrying.value ? AUCTION_RETRY_MS : false)),
  })
  watchEffect(() => {
    retrying.value = awaitingAuction(plan.value, query.data.value ?? null)
  })
  return { query, plan }
}
