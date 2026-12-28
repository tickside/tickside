import { requestJson } from '../../http/request'
import { monthlyRevenueSchema, normalizeMonthlyRevenue } from '../monthly-revenue'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

const LIST = 'mopsfin_t187ap05_O'

/** Every company's latest month (data-sources §20). */
export async function fetchTpexMonthlyRevenue(signal?: AbortSignal) {
  const rows = await requestJson(
    `${TPEX_OPENAPI}/${LIST}`,
    monthlyRevenueSchema({ source: TPEX_SOURCE, list: LIST }),
    { source: TPEX_SOURCE, signal, limiter: tpexLimiter },
  )
  return normalizeMonthlyRevenue('otc', rows)
}
