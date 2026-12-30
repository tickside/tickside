import type {
  CompanyEarnings,
  CompanyMonth,
  CompanyReport,
  Valuation,
} from '../../domain/fundamentals'
import type { InstrumentId } from '../../domain/instrument'
import { datasetsOf, type Condition } from './condition'
import {
  earningsSeries,
  reportSeries,
  salesSeries,
  sizeSeries,
  valuationSeries,
  worthSeries,
  type DatasetId,
  type StockHistory,
} from './history'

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

/** Those `conditions` read. */
export const companyDatasetsOf = (conditions: readonly Condition[]) =>
  new Set(conditions.flatMap((one) => [...datasetsOf(one)].filter(isCompanyDataset)))

/**
 * What a dataset has of a stock on `day`, which closed at `close`: nothing where it has none, which
 * is not known rather than not met.
 */
export type StockReader = (id: InstrumentId, day: string, close: number | null) => StockHistory

type ById<T> = ReadonlyMap<InstrumentId, T>
interface Shares {
  shares: number | null
  capital: number | null
}

/** By dataset, what reads a stock's out of the table of a whole exchange. */
export const COMPANY_READERS = {
  valuation:
    (all: Readonly<Partial<Record<InstrumentId, Valuation>>>): StockReader =>
    (id, day) => {
      const own = all[id]
      return own ? { valuation: valuationSeries(day, own) } : {}
    },
  earnings:
    (all: ById<CompanyEarnings>): StockReader =>
    (id, day) => {
      const own = all.get(id)
      return own ? { earnings: earningsSeries(day, own) } : {}
    },
  sales:
    (all: ById<CompanyMonth>): StockReader =>
    (id, day) => {
      const own = all.get(id)
      return own ? { sales: salesSeries(day, own) } : {}
    },
  report:
    (all: ById<CompanyReport>): StockReader =>
    (id, day) => {
      const own = all.get(id)
      return own ? { report: reportSeries(day, own) } : {}
    },
  size:
    (all: ById<Shares>): StockReader =>
    (id, day, close) => {
      const own = all.get(id)
      return own ? { size: sizeSeries(day, close, own) } : {}
    },
  worth:
    ({ sizes, months }: { sizes: ById<Shares>; months: ById<CompanyMonth> }): StockReader =>
    (id, day, close) => {
      const [own, month] = [sizes.get(id), months.get(id)]
      return own && month ? { worth: worthSeries(day, close, own, month) } : {}
    },
} satisfies Record<CompanyDataset, unknown>
