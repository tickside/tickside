import { companyDatasetsOf, type CompanyDataset } from '@/queries/companies'

import { asCondition, type ScreenCondition } from './screen-conditions'

interface CompanyData {
  companiesLoading: { readonly value: ReadonlySet<CompanyDataset> }
  companiesFailed: { readonly value: ReadonlySet<CompanyDataset> }
}

/** Whether what `condition` takes of the companies is still on its way, or did not come. */
export function missingOf(
  condition: ScreenCondition,
  { companiesLoading, companiesFailed }: CompanyData,
): 'coming' | 'failed' | undefined {
  const taken = [...companyDatasetsOf([asCondition(condition)])]
  if (taken.some((one) => companiesLoading.value.has(one))) return 'coming'
  return taken.some((one) => companiesFailed.value.has(one)) ? 'failed' : undefined
}

/** In place of 「沒有股票符合條件」, where it is only that a must cannot be judged. */
export const UNTOLD = '看不出哪些股票符合條件'
export const isUntold = (found: number, required: readonly ScreenCondition[], data: CompanyData) =>
  found === 0 && required.some((one) => missingOf(one, data) === 'failed')
