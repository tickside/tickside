import { useQuery } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import { isTaiwanSecurity } from '@tickside/core/domain/market-day'

import { COMPANY_STALE_MS, companyKeys } from './company-keys'

/**
 * A Taiwan company's basic facts (Yahoo `fundamental`, data-sources §13.1): 基本〔公司〕's 公司資料,
 * and the share count behind 市值 and 週轉率 in the quote figures. One ~4 KB request that Yahoo
 * refreshes once a day (about 08:02), so it shares the company history's 12 hours and persistence.
 * The source loads inside the query: the quote figures sit in the detail page's own chunk, which
 * should not carry Yahoo's company parsers until someone looks at them.
 */
export function useCompanyProfile(
  id: MaybeRefOrGetter<InstrumentId>,
  enabled: MaybeRefOrGetter<boolean> = true,
) {
  return useQuery({
    queryKey: computed(() => companyKeys.part('profile', toValue(id))),
    queryFn: async ({ signal }) => {
      const { fetchYahooCompany } = await import('@tickside/core/data/sources/yahoo/fundamentals')
      return fetchYahooCompany(toValue(id), signal)
    },
    enabled: computed(() => isTaiwanSecurity(toValue(id)) && toValue(enabled)),
    staleTime: COMPANY_STALE_MS,
  })
}
