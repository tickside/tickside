import { computed, type MaybeRefOrGetter } from 'vue'

import type { CompanyMonth } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { LISTING_VENUES, type ListingVenue } from '@tickside/core/domain/market-day'
import { fetchCompanyMonths } from '@tickside/core/services/company-months'

import { usePostClose, type PostCloseSource } from './post-close'

const DAY_MS = 24 * 60 * 60_000

/** Every company's latest month and industry: new companies turn up any day of the first ten. */
const companyMonths: PostCloseSource<CompanyMonth[], ListingVenue> = {
  name: 'company-months',
  shape: 2,
  fetch: async (_, venue, signal) => ({ data: await fetchCompanyMonths(venue, signal) }),
  asOf: (rows) => rows.reduce((latest, { month }) => (month > latest ? month : latest), ''),
  due: ({ asked }, now) => now.getTime() - asked >= DAY_MS,
}

const asIs = (rows: CompanyMonth[]) => rows

const byId = (rows: CompanyMonth[]) => new Map(rows.map((row) => [row.id, row]))

/** The latest month of every company of one exchange. */
export const useCompanyMonths = (venue: ListingVenue, enabled: MaybeRefOrGetter<boolean>) =>
  usePostClose(companyMonths, venue, byId, enabled)

/** The industry of each company, `null` until both exchanges' lists are in; asked once a day. */
export function useIndustries(enabled: MaybeRefOrGetter<boolean> = true) {
  const queries = LISTING_VENUES.map((venue) => usePostClose(companyMonths, venue, asIs, enabled))
  return {
    industries: computed<ReadonlyMap<InstrumentId, string> | null>(() => {
      if (queries.some(({ data }) => !data.value)) return null
      return new Map(
        queries.flatMap(({ data }) => (data.value ?? []).map(({ id, industry }) => [id, industry])),
      )
    }),
    error: computed(() => queries.find(({ error }) => error.value)?.error.value ?? null),
    retry: () => {
      for (const query of queries) if (query.isError.value) void query.refetch()
    },
  }
}
