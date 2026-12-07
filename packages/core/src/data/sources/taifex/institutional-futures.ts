import { z } from 'zod/mini'

import type { FuturesInstitutional, FuturesPosition } from '../../../domain/chips'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { TAIFEX_OPENAPI, TAIFEX_SOURCE, taifexDate, taifexNumber, taifexLimiter } from './client'

// docs/research/data-sources.md §6.1
const rowSchema = z.object({
  Date: z.string(),
  ContractCode: z.string(),
  Item: z.string(),
  'TradingVolume(Net)': z.string(),
  'OpenInterest(Long)': z.string(),
  'OpenInterest(Short)': z.string(),
  'OpenInterest(Net)': z.string(),
  'ContractValueofOpenInterest(Net)(Thousands)': z.string(),
})
const institutionalSchema = z.array(rowSchema)

export type InstitutionalFuturesResponse = z.infer<typeof institutionalSchema>
export { institutionalSchema as institutionalFuturesSchema }

const GROUPS: Record<string, 'foreign' | 'trust' | 'dealer'> = {
  外資及陸資: 'foreign',
  投信: 'trust',
  自營商: 'dealer',
}

function position(row: z.infer<typeof rowSchema>): FuturesPosition {
  return {
    tradedNet: taifexNumber(row['TradingVolume(Net)']),
    openLong: taifexNumber(row['OpenInterest(Long)']),
    openShort: taifexNumber(row['OpenInterest(Short)']),
    openNet: taifexNumber(row['OpenInterest(Net)']),
    openNetValue: taifexNumber(row['ContractValueofOpenInterest(Net)(Thousands)']) * 1000,
  }
}

/** Positions per contract, keyed by TAIFEX's contract name; contracts lacking a group are left out. */
export function normalizeInstitutionalFutures(
  response: InstitutionalFuturesResponse,
): Record<string, FuturesInstitutional> {
  const byContract = new Map<string, Partial<FuturesInstitutional>>()
  try {
    for (const row of response) {
      const group = GROUPS[row.Item]
      if (!group) continue
      const entry = byContract.get(row.ContractCode) ?? {
        date: taifexDate(row.Date),
        contract: row.ContractCode,
      }
      entry[group] = position(row)
      byContract.set(row.ContractCode, entry)
    }
  } catch (cause) {
    throw new SourceError('schema', TAIFEX_SOURCE, 'institutional futures: non-numeric field', {
      cause,
    })
  }
  const result: Record<string, FuturesInstitutional> = {}
  for (const [contract, { date, foreign, trust, dealer }] of byContract) {
    if (date && foreign && trust && dealer)
      result[contract] = { date, contract, foreign, trust, dealer }
  }
  return result
}

/** The latest trading day's institutional futures positions, per contract (`臺股期貨` is TX). */
export async function fetchTaifexInstitutionalFutures(
  signal?: AbortSignal,
): Promise<Record<string, FuturesInstitutional>> {
  const url = `${TAIFEX_OPENAPI}/MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate`
  const response = await requestJson(url, institutionalSchema, {
    source: TAIFEX_SOURCE,
    signal,
    limiter: taifexLimiter,
  })
  return normalizeInstitutionalFutures(response)
}
