import { z } from 'zod/mini'

import type { DirectoryEntry } from '../../../domain/directory'
import { instrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

const resultSchema = z.object({
  symbol: z.string(),
  name: z.optional(z.nullable(z.string())),
  exch: z.optional(z.nullable(z.string())),
  type: z.optional(z.nullable(z.string())),
})

export const autocompleteSchema = z.object({
  ResultSet: z.object({
    Result: rowsOf(resultSchema, { source: YAHOO_SOURCE, list: 'autocomplete' }),
  }),
})

/**
 * US listings only (Taiwan securities come from the local directory; TAIFEX futures are not in
 * Yahoo's autocomplete). Exchange codes as returned by Yahoo; `type`: S = stock, E = ETF, I = index.
 */
const US_EXCHANGES = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS', 'NIM', 'SNP', 'DJI'])
const US_TYPES = new Set(['S', 'E', 'I'])

export function normalizeAutocomplete(
  response: z.infer<typeof autocompleteSchema>,
): DirectoryEntry[] {
  return response.ResultSet.Result.flatMap(({ symbol, name, exch, type }) => {
    if (!exch || !US_EXCHANGES.has(exch) || !type || !US_TYPES.has(type)) return []
    try {
      return [{ id: instrumentId('us', symbol), code: symbol, name: name ?? symbol }]
    } catch {
      return []
    }
  })
}

export async function searchYahooUs(
  query: string,
  signal?: AbortSignal,
): Promise<DirectoryEntry[]> {
  const url = `${YAHOO_RESOURCE}/AutocompleteService;query=${encodeURIComponent(query)}`
  const response = await requestJson(url, autocompleteSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeAutocomplete(response)
}
