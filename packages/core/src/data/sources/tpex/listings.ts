import { z } from 'zod/mini'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { listingsOf } from '../listings'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

const LIST = 'mopsfin_t187ap03_O'
/** The size is extra: the market's history (`market-seed`) must not fail for want of it. */
export const tpexListingsSchema = rowsOf(
  z.object({
    SecuritiesCompanyCode: z.string(),
    DateOfListing: z.string(),
    IssueShares: z.nullish(z.string()),
    'Paidin.Capital.NTDollars': z.nullish(z.string()),
  }),
  {
    source: TPEX_SOURCE,
    list: LIST,
  },
)

export const normalizeTpexListings = (rows: z.infer<typeof tpexListingsSchema>) =>
  listingsOf(
    'otc',
    rows.map((row) => ({
      code: row.SecuritiesCompanyCode,
      since: row.DateOfListing,
      shares: row.IssueShares,
      capital: row['Paidin.Capital.NTDollars'],
    })),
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
