import { computed, toValue, type ComputedRef, type MaybeRefOrGetter, type Ref } from 'vue'

import { datasetsOf, type Condition } from '@tickside/core/compute/stock-features/condition'
import {
  earningsSeries,
  reportSeries,
  salesSeries,
  sizeSeries,
  valuationSeries,
  worthSeries,
  type DatasetId,
  type StockHistory,
} from '@tickside/core/compute/stock-features/history'
import type { CompanyEarnings, CompanyReport } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import { LISTING_VENUES, type ListingVenue } from '@tickside/core/domain/market-day'
import {
  fetchCompanyEarnings,
  fetchCompanyReports,
  fetchListings,
} from '@tickside/core/services/companies'
import { latestMarketDay } from '@tickside/core/services/market-days'

import { useCompanyMonths } from './company-months'
import { useValuations } from './exchange-tables'
import { usePostClose, type PostCloseSource } from './post-close'

/** What a condition can read of a company rather than of its trading. */
export const COMPANY_DATASETS = [
  'valuation',
  'earnings',
  'sales',
  'report',
  'size',
  'worth',
] as const satisfies readonly DatasetId[]
export type CompanyDataset = (typeof COMPANY_DATASETS)[number]
export const isCompanyDataset = (dataset: DatasetId): dataset is CompanyDataset =>
  (COMPANY_DATASETS as readonly DatasetId[]).includes(dataset)

const DAY_MS = 24 * 60 * 60_000
/** They change with a quarter's reports, which come in on any day of a month or more. */
const onceADay = ({ asked }: { asked: number }, now: Date) => now.getTime() - asked >= DAY_MS
const latestQuarter = (rows: readonly { quarter: string }[]) =>
  rows.reduce((latest, { quarter }) => (quarter > latest ? quarter : latest), '')

const reports: PostCloseSource<CompanyReport[], ListingVenue> = {
  name: 'company-reports',
  shape: 1,
  // Some 2 MB each, of which this keeps a tenth.
  fetch: async (_, venue, signal) => ({ data: await fetchCompanyReports(venue, signal) }),
  asOf: latestQuarter,
  due: onceADay,
}
const earnings: PostCloseSource<CompanyEarnings[], ListingVenue> = {
  name: 'company-earnings',
  shape: 1,
  fetch: async (_, venue, signal) => ({
    data: await fetchCompanyEarnings(venue, latestMarketDay(new Date()), signal),
  }),
  asOf: latestQuarter,
  due: onceADay,
}
type Listings = Awaited<ReturnType<typeof fetchListings>>
const listings: PostCloseSource<Listings, ListingVenue> = {
  name: 'company-listings',
  shape: 1,
  fetch: async (_, venue, signal) => ({ data: await fetchListings(venue, signal) }),
  asOf: (rows) => rows.reduce((latest, { since }) => (since > latest ? since : latest), ''),
  due: onceADay,
}

const byId = <T extends { id: InstrumentId }>(rows: readonly T[]) =>
  new Map(rows.map((row) => [row.id, row]))

/** The latest of days, months or quarters, which are in order as text. */
const last = (all: readonly (string | undefined)[]) =>
  all.reduce<string | null>((most, one) => (one && one > (most ?? '') ? one : most), null)

/** A query, whatever its data. */
interface Asked {
  data: Readonly<Ref<unknown>>
  isError: Readonly<Ref<boolean>>
  refetch: () => Promise<unknown>
}

/** Those `conditions` read, each fetched only then. */
export const companyDatasetsOf = (conditions: readonly Condition[]) =>
  new Set(conditions.flatMap((one) => [...datasetsOf(one)].filter(isCompanyDataset)))

/** What one dataset has of a stock on `day`, which closed at `close`. */
type Reader = (id: InstrumentId, day: string, close: number | null) => Partial<StockHistory>
export type CompanyReaders = Readonly<Record<CompanyDataset, ComputedRef<Reader | null>>>

const reader = <T>(data: () => T | undefined, read: (all: T) => Reader) =>
  computed(() => {
    const all = data()
    return all === undefined ? null : read(all)
  })

/**
 * What the exchanges tell of every company, for the datasets in `wanted` alone: nothing is fetched
 * for conditions nobody looks at. A reader is `null` until its data are in, so that a condition on
 * them is not known rather than not met.
 */
export function useCompanies(
  wanted: MaybeRefOrGetter<ReadonlySet<DatasetId>>,
  among: MaybeRefOrGetter<readonly ListingVenue[]> = LISTING_VENUES,
): {
  venues: { venue: ListingVenue; readers: CompanyReaders }[]
  loading: ComputedRef<ReadonlySet<CompanyDataset>>
  failed: ComputedRef<ReadonlySet<CompanyDataset>>
  /** The latest each is of: a day, a quarter, a month; `null` until in. */
  latest: ComputedRef<{ valuation: string | null; report: string | null; sales: string | null }>
  retry: () => void
} {
  const venues = LISTING_VENUES.map((venue) => {
    const here = (...takers: CompanyDataset[]) =>
      computed(
        () => toValue(among).includes(venue) && takers.some((taker) => toValue(wanted).has(taker)),
      )
    return {
      venue,
      valuation: useValuations(venue, here('valuation')),
      earnings: usePostClose(earnings, venue, byId<CompanyEarnings>, here('earnings')),
      sales: useCompanyMonths(venue, here('sales', 'worth')),
      report: usePostClose(reports, venue, byId<CompanyReport>, here('report')),
      size: usePostClose(listings, venue, byId<Listings[number]>, here('size', 'worth')),
    }
  })
  /** The queries each dataset takes. */
  const queriesOf = (dataset: CompanyDataset): Asked[] =>
    venues.flatMap((one): Asked[] => {
      if (!toValue(among).includes(one.venue)) return []
      return dataset === 'worth' ? [one.size, one.sales] : [one[dataset]]
    })
  const those = (has: (query: Asked) => boolean) =>
    computed<ReadonlySet<CompanyDataset>>(
      () =>
        new Set(
          COMPANY_DATASETS.filter(
            (dataset) => toValue(wanted).has(dataset) && queriesOf(dataset).some(has),
          ),
        ),
    )
  return {
    venues: venues.map(({ venue, valuation, earnings: eps, sales, report, size }) => {
      return {
        venue,
        readers: {
          valuation: reader(
            () => valuation.data.value,
            (all) => (id, day) => {
              const own = all[id]
              return own ? { valuation: valuationSeries(day, own) } : {}
            },
          ),
          earnings: reader(
            () => eps.data.value,
            (all) => (id, day) => {
              const own = all.get(id)
              return own ? { earnings: earningsSeries(day, own) } : {}
            },
          ),
          sales: reader(
            () => sales.data.value,
            (all) => (id, day) => {
              const own = all.get(id)
              return own ? { sales: salesSeries(day, own) } : {}
            },
          ),
          report: reader(
            () => report.data.value,
            (all) => (id, day) => {
              const own = all.get(id)
              return own ? { report: reportSeries(day, own) } : {}
            },
          ),
          size: reader(
            () => size.data.value,
            (all) => (id, day, close) => {
              const own = all.get(id)
              return own ? { size: sizeSeries(day, close, own) } : {}
            },
          ),
          worth: reader(
            () =>
              size.data.value && sales.data.value
                ? { sizes: size.data.value, months: sales.data.value }
                : undefined,
            ({ sizes, months }) =>
              (id, day, close) => {
                const [own, month] = [sizes.get(id), months.get(id)]
                return own && month ? { worth: worthSeries(day, close, own, month) } : {}
              },
          ),
        },
      }
    }),
    loading: those((query) => query.data.value === undefined && !query.isError.value),
    failed: those((query) => query.data.value === undefined && query.isError.value),
    latest: computed(() => {
      return {
        valuation: last(
          venues.map((one) => Object.values(one.valuation.data.value ?? {})[0]?.date),
        ),
        report: last(
          venues.flatMap((one) =>
            [...(one.report.data.value?.values() ?? [])].map(({ quarter }) => quarter),
          ),
        ),
        sales: last(
          venues.flatMap((one) =>
            [...(one.sales.data.value?.values() ?? [])].map(({ month }) => month),
          ),
        ),
      }
    }),
    retry: () => {
      const all = COMPANY_DATASETS.filter((one) => toValue(wanted).has(one)).flatMap(queriesOf)
      for (const query of new Set(all)) if (query.isError.value) void query.refetch()
    },
  }
}
