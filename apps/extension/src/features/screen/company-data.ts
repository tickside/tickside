import {
  readsHolderTable,
  sheetDaysOf,
  stockDatasetsOf,
} from '@tickside/core/compute/screening/needs'
import {
  companyDatasetsOf,
  type CompanyDataset,
} from '@tickside/core/compute/stock-features/companies'
import type { SheetId } from '@tickside/core/domain/market-sheet'
import type { StockDataset } from '@tickside/core/domain/stock-rows'

import { asCondition, type ScreenCondition } from './screen-conditions'

type Kinds<T> = { readonly value: ReadonlySet<T> }
interface MarketData {
  companiesLoading: Kinds<CompanyDataset>
  companiesFailed: Kinds<CompanyDataset>
  sheets: { loading: Kinds<SheetId>; failed: Kinds<SheetId>; offered: Kinds<SheetId> }
  /** What is asked for a stock at a time. */
  rows: {
    loading: Kinds<StockDataset>
    failed: Kinds<StockDataset>
    offered: Kinds<StockDataset>
    isAllLate: { readonly value: boolean }
  }
  holderTable: { loading: { readonly value: boolean }; failed: { readonly value: boolean } }
}
/** `offered`: it takes minutes to download, and waits for a yes. */
export type Missing = 'coming' | 'failed' | 'offered'

/** Whether what `condition` takes besides closes is still on its way, did not come, or waits. */
export function missingOf(
  condition: ScreenCondition,
  { companiesLoading, companiesFailed, sheets, rows, holderTable }: MarketData,
): Missing | undefined {
  const own = [asCondition(condition)]
  const byStock = stockDatasetsOf(own[0]!)
  const table = readsHolderTable(own[0]!)
  const companies = [...companyDatasetsOf(own)]
  const reports = [...sheetDaysOf(own).keys()]
  if (companies.some((one) => companiesLoading.value.has(one))) return 'coming'
  if (companies.some((one) => companiesFailed.value.has(one))) return 'failed'
  if (table && holderTable.loading.value) return 'coming'
  if (table && holderTable.failed.value) return 'failed'
  if (byStock.some((one) => rows.failed.value.has(one))) return 'failed'
  if (byStock.some((one) => rows.offered.value.has(one))) return 'offered'
  if (byStock.some((one) => rows.loading.value.has(one))) return 'coming'
  // In this order: what is fetched again after a failure is on its way.
  if (reports.some((one) => sheets.loading.value.has(one))) return 'coming'
  if (reports.some((one) => sheets.failed.value.has(one))) return 'failed'
  return reports.some((one) => sheets.offered.value.has(one)) ? 'offered' : undefined
}

/** In place of 「沒有股票符合條件」, where it is only that a must cannot be judged. */
export const UNTOLD = '看不出哪些股票符合條件'
export const isUntold = (found: number, required: readonly ScreenCondition[], data: MarketData) =>
  found === 0 &&
  required.some(
    (one) =>
      ['failed', 'offered'].includes(missingOf(one, data) ?? '') ||
      (data.rows.isAllLate.value && stockDatasetsOf(asCondition(one)).includes('brokers')),
  )
