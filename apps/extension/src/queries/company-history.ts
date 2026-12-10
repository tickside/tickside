import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  fetchYahooCalendar,
  fetchYahooDividends,
  fetchYahooMonthlyRevenue,
  fetchYahooPeRiver,
  fetchYahooQuarterlyResults,
} from '@tickside/core/data/sources/yahoo/fundamentals'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'

/** Taiwan listed securities only: Yahoo has no company history for US stocks (ADR 0019). */
const isTaiwanSecurity = (id: InstrumentId) => {
  const venue = venueOf(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id)
}

/*
 * Company history from Yahoo (ADR 0019) for 基本: one request per part, fetched only by the
 * section that shows it, never polled. Its own module, apart from `fundamentals.ts`: the watchlist
 * imports that one, and this source must stay out of the popup's first chunk. It changes at most once a day (monthly revenue by the 10th, quarterly
 * reports, announced dividends), so 12 hours fresh, and persisted (`company` in
 * queries/persistence.ts) so a popup reopened within that time shows it at once.
 */
const COMPANY_STALE_MS = 12 * 60 * 60_000

/** Persisted: bump the version when a part's shape (core `domain/fundamentals.ts`) changes. */
export const companyKeys = {
  part: (part: string, id: InstrumentId, ...rest: string[]) =>
    ['company', 1, part, id, ...rest] as const,
}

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
