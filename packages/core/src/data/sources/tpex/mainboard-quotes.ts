import { z } from 'zod/mini'

import type { DirectoryEntry } from '../../../domain/directory'
import { instrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

// Every OTC (TPEx mainboard) security that traded on the last session (~1,000).
const rowSchema = z.object({ SecuritiesCompanyCode: z.string(), CompanyName: z.string() })
export const mainboardQuotesSchema = z.array(rowSchema)

export function normalizeMainboardQuotes(
  rows: z.infer<typeof mainboardQuotesSchema>,
): DirectoryEntry[] {
  return rows.flatMap(({ SecuritiesCompanyCode, CompanyName }) => {
    const code = SecuritiesCompanyCode.trim()
    try {
      return [{ id: instrumentId('otc', code), code, name: CompanyName.trim() }]
    } catch {
      return []
    }
  })
}

/** OTC securities for the search directory. ~360 KB; cache it for the day. */
export async function fetchTpexDirectory(signal?: AbortSignal): Promise<DirectoryEntry[]> {
  const rows = await requestJson(`${TPEX_OPENAPI}/tpex_mainboard_quotes`, mainboardQuotesSchema, {
    source: TPEX_SOURCE,
    signal,
    limiter: tpexLimiter,
  })
  return normalizeMainboardQuotes(rows)
}
