import { z } from 'zod/mini'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { listingsOf } from '../listings'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

const LIST = 'mopsfin_t187ap03_O'
export const tpexListingsSchema = rowsOf(
  z.object({ SecuritiesCompanyCode: z.string(), DateOfListing: z.string() }),
  {
    source: TPEX_SOURCE,
    list: LIST,
  },
)

export const normalizeTpexListings = (rows: z.infer<typeof tpexListingsSchema>) =>
  listingsOf(
    'otc',
    rows.map((row) => ({ code: row.SecuritiesCompanyCode, since: row.DateOfListing })),
  )

/** Every company listed now, with the day it was (data-sources §20). */
export async function fetchTpexListings(signal?: AbortSignal) {
  const rows = await requestJson(`${TPEX_OPENAPI}/${LIST}`, tpexListingsSchema, {
    source: TPEX_SOURCE,
    signal,
    limiter: tpexLimiter,
    timeoutMs: 20_000,
  })
  return normalizeTpexListings(rows)
}
