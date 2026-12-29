import { requestJson } from '../../http/request'
import { normalizeShares, sharesSchema } from '../shares-table'
import { TPEX_SOURCE, tpexLimiter } from './client'

/** Every company's shares and close on `date` (~150 KB); `null` when there are none for that day. */
export async function fetchTpexShares(date: string, signal?: AbortSignal) {
  const response = await requestJson(
    `https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?date=${encodeURIComponent(date.replaceAll('-', '/'))}&type=EW&response=json`,
    sharesSchema,
    { source: TPEX_SOURCE, signal, limiter: tpexLimiter, timeoutMs: 20_000 },
  )
  return normalizeShares('otc', response, date, { source: TPEX_SOURCE, list: 'afterTrading/otc' })
}
