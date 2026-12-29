import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import {
  fetchTpexExRights,
  fetchTpexValuation,
} from '@tickside/core/data/sources/tpex/fundamentals'
import {
  fetchTwseExRights,
  fetchTwseValuation,
} from '@tickside/core/data/sources/twse/fundamentals'
import type { ExRightsEvent, Valuation } from '@tickside/core/domain/fundamentals'
import { isIndex, venueOf, type InstrumentId } from '@tickside/core/domain/instrument'
import { postCloseDue } from '@tickside/core/domain/publication'

import { usePostClose, type PostCloseSource } from './post-close'

// Apart from `fundamentals.ts`, which the watchlist imports: neither these sources nor the store
// belong in the popup's first chunk.

/** Announced weeks ahead. */
const EX_RIGHTS_CHECK_MS = 6 * 60 * 60_000

/** Taiwan stocks only (TWSE / TPEx publish them); `null` venue = not applicable. */
function twMarket(id: InstrumentId): 'tse' | 'otc' | null {
  const venue = venueOf(id)
  return (venue === 'tse' || venue === 'otc') && !isIndex(id) ? venue : null
}

/**
 * Daily valuation tables (P/E, yield, P/B; ~110–150 KB per market) and announced ex-rights dates,
 * one per market and only when a Taiwan stock's detail page asks; kept on disk (`post-close.ts`).
 */
const valuations: PostCloseSource<Partial<Record<InstrumentId, Valuation>>, 'tse' | 'otc'> = {
  name: 'valuation',
  shape: 1,
  fetch: async (_client, market, signal) => ({
    data: await (market === 'otc' ? fetchTpexValuation : fetchTwseValuation)(signal),
  }),
  asOf: (table) => Object.values(table)[0]?.date ?? '',
  due: (known, now, holidays) => postCloseDue('valuation', known, now, holidays),
}

/** Dates to come, so the table has none of its own: the one asked for last is the newest. */
const exRights: PostCloseSource<Partial<Record<InstrumentId, ExRightsEvent[]>>, 'tse' | 'otc'> = {
  name: 'ex-rights',
  shape: 1,
  fetch: async (_client, market, signal) => ({
    data: await (market === 'otc' ? fetchTpexExRights : fetchTwseExRights)(signal),
  }),
  asOf: (table) => (Object.keys(table).length > 0 ? 'announced' : ''),
  due: ({ asked }, now) => now.getTime() - asked >= EX_RIGHTS_CHECK_MS,
}

/** `enabled`: only while a view shows it (an ETF's 〔配息〕 needs no P/E table). */
export function useValuation(
  id: MaybeRefOrGetter<InstrumentId>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const market = computed(() => twMarket(toValue(id)))
  const table = usePostClose(
    valuations,
    () => market.value ?? 'tse',
    (all) => all,
    () => market.value !== null && toValue(enabled),
  )
  return {
    data: computed(() => table.data.value?.[toValue(id)] ?? null),
    isLoading: table.isLoading,
    isError: table.isError,
  }
}

/** The whole table of one exchange. */
export const useValuations = (market: 'tse' | 'otc', enabled: MaybeRefOrGetter<boolean>) =>
  usePostClose(valuations, market, (all) => all, enabled)

/** Every Taiwan security's announced ex-rights dates; empty until they are in. */
export function useExDates(enabled: MaybeRefOrGetter<boolean>) {
  const tables = (['tse', 'otc'] as const).map((market) =>
    usePostClose(exRights, market, (all) => all, enabled),
  )
  return computed(
    () =>
      new Map<string, readonly string[]>(
        tables.flatMap(({ data }) =>
          Object.entries(data.value ?? {}).map(
            ([id, events]) => [id, (events ?? []).map(({ date }) => date)] as const,
          ),
        ),
      ),
  )
}

/** `enabled`: only while a view shows it (an ETF's 〔概況〕 needs no ex-rights table). */
export function useExRights(
  id: MaybeRefOrGetter<InstrumentId>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  const market = computed(() => twMarket(toValue(id)))
  const table = usePostClose(
    exRights,
    () => market.value ?? 'tse',
    (all) => all,
    () => market.value !== null && toValue(enabled),
  )
  return {
    data: computed(() => table.data.value?.[toValue(id)] ?? []),
    isLoading: table.isLoading,
    isError: table.isError,
  }
}
