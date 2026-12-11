import { useQuery } from '@tanstack/vue-query'

import { fetchHighLowCounts } from '@tickside/core/services/market-overview'

import { usePollWhileOpen } from './poll'

/**
 * Yahoo refreshes each screener result on its own, every ten-odd minutes (data-sources §17), so
 * polling faster than this only repeats the same counts.
 */
const HIGH_LOW_POLL_MS = 5 * 60_000

/**
 * How many listed and OTC stocks are at a 20-, 60- or 240-day high, or a 240-day low: four small
 * screener requests while 漲跌家數 is on screen, every 5 minutes in the session. Not persisted:
 * the counts move during the day, and an old answer reopened would read as now.
 */
export function useHighLowCounts() {
  const refetchInterval = usePollWhileOpen(HIGH_LOW_POLL_MS, ['tse', 'otc'])
  return useQuery({
    queryKey: ['high-low-counts'] as const,
    queryFn: ({ signal }) => fetchHighLowCounts(signal),
    staleTime: HIGH_LOW_POLL_MS,
    refetchInterval,
  })
}
