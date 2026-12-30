import { useQueries, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooEtfProfile, fetchYahooEtfsHolding } from '@tickside/core/data/sources/yahoo/etf'
import {
  fetchYahooCalendar,
  fetchYahooDividends,
  fetchYahooMonthlyRevenue,
  fetchYahooPeRiver,
  fetchYahooQuarterlyResults,
} from '@tickside/core/data/sources/yahoo/fundamentals'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { isTaiwanSecurity } from '@tickside/core/domain/market-day'

import { COMPANY_STALE_MS, companyKeys } from './company-keys'

export { companyKeys }

/*
 * Company history from Yahoo (ADR 0019) for 基本: one request per part, fetched only by the
 * section that shows it, never polled. Its own module, apart from `fundamentals.ts`: the watchlist
 * imports that one, and this source must stay out of the popup's first chunk. Fresh for 12 hours
 * and persisted (`company-keys.ts`).
 */

function useCompanyPart<T>(
  part: string,
  id: MaybeRefOrGetter<InstrumentId>,
  fetch: (id: InstrumentId, signal: AbortSignal) => Promise<T>,
  /** Extra key parts, e.g. the day a result depends on. */
  extra: () => string[] = () => [],
  wanted: MaybeRefOrGetter<boolean> = true,
) {
  return useQuery({
    queryKey: computed(() => companyKeys.part(part, toValue(id), ...extra())),
    queryFn: ({ signal }) => fetch(toValue(id), signal),
    enabled: computed(() => toValue(wanted) && isTaiwanSecurity(toValue(id))),
    staleTime: COMPANY_STALE_MS,
  })
}

/** Up to 60 months, newest first (an ETF has none). */
export const useMonthlyRevenue = (
  id: MaybeRefOrGetter<InstrumentId>,
  wanted?: MaybeRefOrGetter<boolean>,
) => useCompanyPart('revenue', id, fetchYahooMonthlyRevenue, undefined, wanted)

/** Up to 20 quarters, newest first (an ETF has none). */
export const useQuarterlyResults = (id: MaybeRefOrGetter<InstrumentId>) =>
  useCompanyPart('earnings', id, fetchYahooQuarterlyResults)

/**
 * Every payout. Keyed by the Taipei day: core decides `upcoming` (and drops the close and yield
 * of a payout not yet ex) against the day it fetched, so yesterday's answer would keep calling
 * today's ex date "announced" and never show its fill.
 */
export function useDividendHistory(
  id: MaybeRefOrGetter<InstrumentId>,
  /** The Taipei day; reactive, so the key and `upcoming` move together at midnight. */
  today: MaybeRefOrGetter<string>,
  wanted?: MaybeRefOrGetter<boolean>,
) {
  return useCompanyPart(
    'dividends',
    id,
    (instrument, signal) => fetchYahooDividends(instrument, signal, toValue(today)),
    () => [toValue(today)],
    wanted,
  )
}

/**
 * The payouts of several instruments at once (the holdings screen, ADR 0020): one Yahoo request
 * each, on the same key as {@link useDividendHistory}, so the holding page and 基本〔股利〕 reuse
 * them. Settled per instrument: `undefined` while the first answer is on its way, `null` when it
 * failed (the position is then replayed without them, as the background does).
 */
export function useDividendHistories(
  ids: MaybeRefOrGetter<readonly InstrumentId[]>,
  today: MaybeRefOrGetter<string>,
) {
  const client = useQueryClient()
  const shown = computed(() => toValue(ids).filter(isTaiwanSecurity))
  const keyOf = (id: InstrumentId) => companyKeys.part('dividends', id, toValue(today))
  const combined = useQueries({
    queries: computed(() =>
      shown.value.map((id) => ({
        queryKey: keyOf(id),
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchYahooDividends(id, signal, toValue(today)),
        staleTime: COMPANY_STALE_MS,
      })),
    ),
    // Results come in the order of the queries they were made for: `combine` runs with those very
    // queries (built from `shown` at that moment), so the i-th result is the i-th id. Pairing them
    // outside, the ids can change a tick before the results catch up and give one instrument
    // another's payouts.
    combine: (results) => {
      const byId = new Map<InstrumentId, DividendPayout[] | null>()
      shown.value.forEach((id, i) => {
        const result = results[i]
        if (result?.data) byId.set(id, result.data.payouts)
        else if (result?.isError) byId.set(id, null)
      })
      return byId
    },
  })
  return {
    byId: computed(() => combined.value),
    /** Asks again for the ones that failed (by key, not by place in the list). */
    retry: () =>
      Promise.all(
        [...combined.value]
          .filter(([, payouts]) => payouts === null)
          .map(([id]) => client.refetchQueries({ queryKey: keyOf(id), exact: true })),
      ),
  }
}

/** The latest 30 company events, newest first. */
export const useCompanyCalendar = (id: MaybeRefOrGetter<InstrumentId>) =>
  useCompanyPart('calendar', id, fetchYahooCalendar)

/** 60 months of average price against P/E multiples. */
export const usePeRiver = (id: MaybeRefOrGetter<InstrumentId>) =>
  useCompanyPart('river', id, fetchYahooPeRiver)

/**
 * An ETF's profile card (data-sources §16): what it tracks, its cost, returns and holdings. The
 * holdings are disclosed weeks to a quarter late and the returns run to the previous trading day,
 * so 12 hours fresh loses nothing.
 */
export const useEtfProfile = (id: MaybeRefOrGetter<InstrumentId>) =>
  useCompanyPart('etf', id, fetchYahooEtfProfile)

/** The ETFs holding a stock, heaviest weight first; month-end data (data-sources §16). */
export const useEtfHolders = (id: MaybeRefOrGetter<InstrumentId>) =>
  useCompanyPart('etf-holders', id, fetchYahooEtfsHolding)
