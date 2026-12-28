import { requestJson } from '../../http/request'
import { monthlyRevenueSchema, normalizeMonthlyRevenue } from '../monthly-revenue'
import { TWSE_OPENAPI, TWSE_SOURCE, twseOpenapiLimiter } from './client'

const LIST = 't187ap05_L'

/** Every company's latest month (data-sources §20). */
export async function fetchTwseMonthlyRevenue(signal?: AbortSignal) {
  const rows = await requestJson(
    `${TWSE_OPENAPI}/opendata/${LIST}`,
    monthlyRevenueSchema({ source: TWSE_SOURCE, list: LIST }),
    { source: TWSE_SOURCE, signal, limiter: twseOpenapiLimiter },
  )
  return normalizeMonthlyRevenue('tse', rows)
}
