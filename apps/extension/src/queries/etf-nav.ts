import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { fetchMisEtfNavAll } from '@tickside/core/data/sources/mis/etf-nav'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'

import { usePollWhileOpen } from './poll'

/**
 * Issuers refresh their estimates on their own schedules; 30 s is what other Taiwan tools poll
 * the same ~65 KB file at (data-sources §1.2).
 */
const NAV_POLL_MS = 30_000

/**
 * An ETF's estimated NAV (預估淨值), refreshed while Taiwan stocks trade; `null` if the file does
 * not list it. The whole file is one query shared by every ETF, so switching ETFs reuses it.
 */
export function useEtfNav(id: MaybeRefOrGetter<InstrumentId>) {
  return useQuery({
    queryKey: ['etf-nav'] as const,
    queryFn: ({ signal }) => fetchMisEtfNavAll(signal),
    staleTime: NAV_POLL_MS,
    refetchInterval: usePollWhileOpen(NAV_POLL_MS, ['tse', 'otc']),
    select: computed(() => {
      const code = parseInstrumentId(toValue(id)).code
      return (all: Awaited<ReturnType<typeof fetchMisEtfNavAll>>) => all[code] ?? null
    }),
  })
}
