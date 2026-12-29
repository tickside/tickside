import { requestJson } from '../../http/request'
import { normalizeShares, sharesSchema } from '../shares-table'
import { TWSE_SOURCE, twseLimiter } from './client'

/** Every company's shares on `date` (~170 KB); `null` when there are none for that day. */
export async function fetchTwseShares(date: string, signal?: AbortSignal) {
  const response = await requestJson(
    `https://www.twse.com.tw/rwd/zh/fund/MI_QFIIS?date=${date.replaceAll('-', '')}&selectType=ALLBUT0999&response=json`,
    sharesSchema,
    { source: TWSE_SOURCE, signal, limiter: twseLimiter, timeoutMs: 20_000 },
  )
  return normalizeShares('tse', response, date, { source: TWSE_SOURCE, list: 'MI_QFIIS' })
}
