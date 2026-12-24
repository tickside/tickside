import { z } from 'zod/mini'

import type { DirectoryEntry } from '../../../domain/directory'
import { instrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { TWSE_OPENAPI, TWSE_SOURCE, twseOpenapiLimiter } from './client'

// Every security that traded on the last session: stocks, ETFs, ETNs, REITs, preferreds (~1,400).
const rowSchema = z.object({ Code: z.string(), Name: z.string() })
export const stockDayAllSchema = z.array(rowSchema)

export function normalizeStockDayAll(rows: z.infer<typeof stockDayAllSchema>): DirectoryEntry[] {
  return rows.flatMap(({ Code, Name }) => {
    try {
      const id = instrumentId('tse', Code.trim())
      return [{ id, code: Code.trim(), name: Name.trim() }]
    } catch {
      return []
    }
  })
}

/** Listed (TWSE) securities for the search directory. ~320 KB; cache it for the day. */
export async function fetchTwseDirectory(signal?: AbortSignal): Promise<DirectoryEntry[]> {
  const rows = await requestJson(
    `${TWSE_OPENAPI}/exchangeReport/STOCK_DAY_ALL`,
    stockDayAllSchema,
    {
      source: TWSE_SOURCE,
      signal,
      limiter: twseOpenapiLimiter,
    },
  )
  return normalizeStockDayAll(rows)
}
