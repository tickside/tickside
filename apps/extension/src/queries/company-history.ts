import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchYahooEtfProfile, fetchYahooEtfsHolding } from '@tickside/core/data/sources/yahoo/etf'
import {
  fetchYahooCalendar,
  fetchYahooDividends,
  fetchYahooMonthlyRevenue,
  fetchYahooPeRiver,
  fetchYahooQuarterlyResults,
} from '@tickside/core/data/sources/yahoo/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'

import { COMPANY_STALE_MS, companyKeys, isTaiwanSecurity } from './company-keys'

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
) {
  return useQuery({
    queryKey: computed(() => companyKeys.part(part, toValue(id), ...extra())),
    queryFn: ({ signal }) => fetch(toValue(id), signal),
    enabled: computed(() => isTaiwanSecurity(toValue(id))),
    staleTime: COMPANY_STALE_MS,
  })
}

/** Up to 60 months, newest first (an ETF has none). */
export const useMonthlyRevenue = (id: MaybeRefOrGetter<InstrumentId>) =>
  useCompanyPart('revenue', id, fetchYahooMonthlyRevenue)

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
) {
  return useCompanyPart(
    'dividends',
    id,
    (instrument, signal) => fetchYahooDividends(instrument, signal, toValue(today)),
    () => [toValue(today)],
  )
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
