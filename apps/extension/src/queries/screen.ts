import { useQueries, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { daysNeeded, type Condition } from '@tickside/core/compute/stock-features/condition'
import type { StockHistory } from '@tickside/core/compute/stock-features/history'
import {
  marketHistories,
  pricesOf,
  screenAll,
  tradedRows,
  type TradedRow,
} from '@tickside/core/compute/stock-features/screen'
import { instrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { LISTING_VENUES, type ListingVenue, type MarketDay } from '@tickside/core/domain/market-day'
import type { RankingMarket } from '@tickside/core/domain/ranking'
import { loadMarketDays } from '@tickside/core/services/market-days'
import { marketDaysDb } from '@/platform/market-days-db'

import { FILLING_REFRESH_MS, madeOfMarketDays, useMarketDaysFill } from './market-days'

/** Kept at least, as 站上均線家數 does: enough for most conditions without waiting again. */
const MIN_DAYS = 60

/**
 * Beyond the days a condition takes: a stock that did not trade on some of them needs older ones.
 * With 60 days for a 60-day average, 186 of TPEx's 903 stocks could not be told; ten more leave
 * hardly any (2026-12-24).
 */
const SPARE_DAYS = 10

/** Trading days of closes to have for `conditions`. */
export const screenDaysOf = (conditions: readonly Condition[]) =>
  Math.max(MIN_DAYS, ...conditions.map((one) => daysNeeded(one) + SPARE_DAYS))

interface VenueStocks {
  /** The latest days kept, oldest first. */
  days: MarketDay[]
  /** By code, adjusted. */
  stocks: Map<string, StockHistory>
}

export interface ScreenRow extends Omit<TradedRow, 'code'> {
  id: InstrumentId
}

export interface Screening {
  /** The trading day judged; `null` until the first is in. */
  date: string | null
  /** Trading days in a row at hand up to then, of the exchange with the fewest. */
  days: number
  /** The most traded first. */
  rows: ScreenRow[]
  /** Stocks too new to tell, or not traded that day. */
  unknown: number
  /** How many meet each condition by itself, in the order given. */
  alone: number[]
}

/**
 * The common stocks of an exchange, or both, that meet every one of `conditions` on the latest
 * trading day kept for all of them (ADR 0027), judged on this device from the whole market's
 * closes (ADR 0025). The closes the conditions take are fetched while this is on screen: minutes
 * the first time, one request an exchange each day after.
 */
export function useScreen(
  market: MaybeRefOrGetter<RankingMarket>,
  conditions: MaybeRefOrGetter<readonly Condition[]>,
) {
  const client = useQueryClient()
  const venues = computed(() => {
    const wanted = toValue(market)
    return LISTING_VENUES.filter((venue) => wanted === 'all' || venue === wanted)
  })
  const enabled = computed(() => toValue(conditions).length > 0)
  const count = computed(() => screenDaysOf(toValue(conditions)))
  // One each whether wanted or not: composables cannot come and go with the choice.
  const fills = LISTING_VENUES.map((venue) => ({
    venue,
    ...useMarketDaysFill(
      venue,
      count,
      computed(() => enabled.value && venues.value.includes(venue)),
    ),
  }))
  const active = computed(() => fills.filter(({ venue }) => venues.value.includes(venue)))

  const stored = useQueries({
    queries: computed(() =>
      active.value.map(({ venue, fill, holidays, ready }) => ({
        queryKey: madeOfMarketDays(venue, 'stocks', count.value),
        queryFn: async (): Promise<VenueStocks> => {
          const { days, adjustments } = await loadMarketDays({
            venue,
            count: count.value,
            store: marketDaysDb,
            holidays: holidays.value,
          })
          const histories = marketHistories(days, adjustments)
          return {
            days,
            stocks: new Map([...histories].map(([code, daily]) => [code, pricesOf(daily)])),
          }
        },
        enabled: ready.value && enabled.value,
        staleTime: Infinity,
        // Reads this device only.
        networkMode: 'always' as const,
        // Some 2,000 stocks: comparing them one by one to keep what is equal costs more than it saves.
        structuralSharing: false,
        // Tens of MB for a year: let go soon after leaving.
        gcTime: 60_000,
        refetchInterval: fill.isFetching.value ? FILLING_REFRESH_MS : (false as const),
      })),
    ),
  })
  for (const { venue, holidays } of fills) {
    // They may arrive late, and decide which dates are gaps.
    watch(holidays, () => {
      void client.invalidateQueries({ queryKey: madeOfMarketDays(venue, 'stocks') })
    })
  }

  // Each step by itself, so that a query merely starting or ending judges nothing again: that
  // takes some 150 ms for a year of both exchanges.
  const loaded = LISTING_VENUES.map((venue) =>
    computed(() => {
      const data = stored.value[active.value.findIndex((of) => of.venue === venue)]?.data
      return data?.days.length ? data : undefined
    }),
  )
  /** One exchange may be a day ahead: both are judged on the same day. */
  const date = computed(
    () =>
      loaded.flatMap(({ value }) => (value ? [value.days.at(-1)!.date] : [])).toSorted()[0] ?? null,
  )
  const judged = LISTING_VENUES.map((venue, i) =>
    computed(() => {
      const data = loaded[i]!.value
      const wanted = toValue(conditions)
      if (!data || date.value === null) return null
      const { days, stocks } = data
      const at = days.findLastIndex((one) => one.date <= date.value!)
      const found = screenAll(stocks, date.value, wanted)
      const day = days[at]
      const rows =
        day?.date === date.value
          ? tradedRows(day, stocks, found.codes).map(({ code, ...row }) => ({
              id: instrumentId(venue, code),
              ...row,
            }))
          : []
      return { days: at + 1, rows, unknown: found.unknown.length, alone: found.alone }
    }),
  )
  const result = computed((): Screening => {
    const parts = judged.flatMap(({ value }) => (value ? [value] : []))
    return {
      date: date.value,
      days: parts.length < active.value.length ? 0 : Math.min(...parts.map(({ days }) => days)),
      rows: parts.flatMap(({ rows }) => rows).toSorted((a, b) => b.turnover - a.turnover),
      unknown: parts.reduce((sum, { unknown }) => sum + unknown, 0),
      alone: toValue(conditions).map((_, i) =>
        parts.reduce((sum, { alone }) => sum + (alone[i] ?? 0), 0),
      ),
    }
  })

  const errorOf = (of: (typeof fills)[number], i: number) =>
    (of.fill.isFetching.value ? null : of.fill.error.value) ?? stored.value[i]?.error ?? null
  return {
    result,
    /** Trading days the conditions take. */
    daysNeeded: count,
    /**
     * Per exchange still fetching days, how far it is; `null` while another page has the turn.
     * Until it is done, stocks may be unknown only for lack of days.
     */
    filling: computed(() =>
      active.value.flatMap(({ venue, fill, progress }): FillingVenue[] =>
        fill.isFetching.value ? [{ venue, progress: progress.value }] : [],
      ),
    ),
    /** The day judged is not the latest whose closes are due. */
    behind: computed(
      () => date.value !== null && active.value.some(({ latest }) => date.value! < latest.value),
    ),
    /** Every day asked for is in; a stock still unknown then stays so. */
    complete: computed(() =>
      active.value.every(
        ({ fill }, i) =>
          fill.isSuccess.value && !fill.isFetching.value && stored.value[i]?.isFetching === false,
      ),
    ),
    /** The day due but not published yet, if any. */
    awaiting: computed(
      () => active.value.map(({ fill }) => fill.data.value?.awaiting).find(Boolean) ?? null,
    ),
    /** Exchanges missing from the result, or not up to date. */
    failed: computed(() =>
      active.value.flatMap((of, i) => {
        const error = errorOf(of, i)
        return error ? [{ venue: of.venue, error }] : []
      }),
    ),
    retry: () => {
      for (const { fill } of active.value) if (fill.isError.value) void fill.refetch()
      for (const one of stored.value) if (one.isError) void one.refetch()
    },
  }
}

export interface FillingVenue {
  venue: ListingVenue
  progress: { saved: number; count: number } | null
}
