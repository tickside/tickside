import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { useIntervalFn, useNow } from '@vueuse/core'
import { computed, onScopeDispose, toValue, type MaybeRefOrGetter } from 'vue'

import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import {
  activeSession,
  isQuoteWindow,
  MARKETS,
  type HolidayCalendar,
} from '@tickside/core/domain/market'
import type { ExtendedTrade } from '@tickside/core/domain/quote'

import {
  hasHostAccess,
  NASDAQ_ORIGINS,
  onPermissionsChanged,
  requestHostAccess,
} from '@/platform/permissions'

import { useMarketCalendars } from './calendars'

// US pre-market, post-market and overnight prices (ADR 0016). A query of their own rather than an
// option on the quote query: Yahoo's prices do not move outside regular hours, so only Nasdaq is
// polled then, and the extension asks only with the optional Nasdaq permission granted.

/**
 * Nasdaq's trade times are to the minute and its API caches for a while (frontier §2.2); its own
 * site refreshes every 30 s, and so does this.
 */
export const EXTENDED_POLL_MS = 30_000

const ACCESS_KEY = ['host-access', 'nasdaq'] as const

/**
 * Whether the optional Nasdaq permission is granted, kept current when it is granted or revoked
 * from any page or from chrome://extensions. `request` must be called straight from a click.
 */
export function useNasdaqAccess(active: MaybeRefOrGetter<boolean> = true) {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ACCESS_KEY,
    queryFn: () => hasHostAccess(NASDAQ_ORIGINS),
    staleTime: 0,
    enabled: computed(() => toValue(active)),
  })
  onScopeDispose(
    onPermissionsChanged(() => void client.invalidateQueries({ queryKey: ACCESS_KEY })),
  )
  const request = async (): Promise<boolean> => {
    // No await before this call: the browser needs the click's user gesture.
    const granted = await requestHostAccess(NASDAQ_ORIGINS)
    client.setQueryData(ACCESS_KEY, granted)
    return granted
  }
  return { granted: computed(() => query.data.value === true), known: query.isSuccess, request }
}

/**
 * When to ask Nasdaq. Never during the regular session (Yahoo's price is the one then). Outside
 * it, once on opening, as the last extended trade is news even on a weekend (Friday's
 * post-market); and repeatedly while an extended session runs.
 */
export function extendedPlan(
  now: Date,
  holidays?: HolidayCalendar,
): { fetch: boolean; poll: boolean } {
  if (activeSession(MARKETS.us, now, { holidays })) return { fetch: false, poll: false }
  return { fetch: true, poll: isQuoteWindow('us', now, holidays, { extended: true }) }
}

/** US securities in `ids` (not indices, which have no extended hours). */
export function extendedIds(ids: readonly InstrumentId[]): InstrumentId[] {
  return ids.filter((id) => venueOf(id) === 'us' && !isIndex(id)).toSorted()
}

/** By instrument id; a plain string key, as `Object.entries` gives it back. */
export type ExtendedTrades = Readonly<Record<string, ExtendedTrade | undefined>>

/**
 * `next` over `previous`, symbol by symbol, keeping the newer trade: a symbol missing from one
 * answer (a failed batch) keeps its last trade, as core's `mergeNewer` does for quotes. An
 * unchanged trade keeps its object, so the quotes built on it stay the same too.
 */
export function keepNewer(previous: ExtendedTrades, next: ExtendedTrades): ExtendedTrades {
  const merged: Record<string, ExtendedTrade | undefined> = { ...previous }
  for (const [id, trade] of Object.entries(next)) {
    const old = merged[id]
    if (
      !trade ||
      (old && (old.time > trade.time || (old.time === trade.time && old.price === trade.price)))
    ) {
      continue
    }
    merged[id] = trade
  }
  return merged
}

/**
 * The last extended-hours trade of each US security in `ids`, by id, while the Nasdaq permission
 * is granted (`undefined` without it, so a revoked permission takes the prices off the screen).
 * Kept when the regular session opens: the quote shows it until Yahoo's first regular trade
 * arrives (`extendedQuoteOf` then no longer pairs them). Nothing runs unless `wanted` and `ids`
 * hold a US security.
 */
export function useExtendedTrades(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  wanted: MaybeRefOrGetter<boolean> = true,
) {
  const client = useQueryClient()
  const us = computed(() => (toValue(wanted) ? extendedIds(toValue(ids)) : []))
  const access = useNasdaqAccess(() => us.value.length > 0)
  const calendars = useMarketCalendars()
  const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
  const plan = computed(() => extendedPlan(now.value, calendars.value.us))
  const key = computed(() => ['extended-trades', us.value.join('|')] as const)
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const previous = client.getQueryData<ExtendedTrades>(key.value) ?? {}
      // The plan follows a minute tick that can lag the open: check the clock itself.
      if (activeSession(MARKETS.us, new Date(), { holidays: calendars.value.us })) return previous
      // Loaded on first use: without the permission or US securities the code never loads.
      const { fetchNasdaqExtended } = await import('@tickside/core/data/sources/nasdaq/watchlist')
      return keepNewer(previous, await fetchNasdaqExtended(us.value, signal))
    },
    enabled: computed(() => access.granted.value && us.value.length > 0 && plan.value.fetch),
    staleTime: EXTENDED_POLL_MS,
    refetchInterval: computed(() => (plan.value.poll ? EXTENDED_POLL_MS : false)),
    placeholderData: keepPreviousData,
  })
  return {
    data: computed(() => (access.granted.value ? query.data.value : undefined)),
    refetch: () => query.refetch(),
  }
}
