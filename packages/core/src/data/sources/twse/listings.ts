import { z } from 'zod/mini'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { listingsOf } from '../listings'
import { TWSE_OPENAPI, TWSE_SOURCE, twseOpenapiLimiter } from './client'

const LIST = 't187ap03_L'
export const twseListingsSchema = rowsOf(z.object({ 公司代號: z.string(), 上市日期: z.string() }), {
  source: TWSE_SOURCE,
  list: LIST,
})

export const normalizeTwseListings = (rows: z.infer<typeof twseListingsSchema>) =>
  listingsOf(
    'tse',
    rows.map((row) => ({ code: row.公司代號, since: row.上市日期 })),
  )

/** Every company listed now, with the day it was (data-sources §20). */
export async function fetchTwseListings(signal?: AbortSignal) {
  const rows = await requestJson(`${TWSE_OPENAPI}/opendata/${LIST}`, twseListingsSchema, {
    source: TWSE_SOURCE,
    signal,
    limiter: twseOpenapiLimiter,
    timeoutMs: 20_000,
  })
  return normalizeTwseListings(rows)
}
