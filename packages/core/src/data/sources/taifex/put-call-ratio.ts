import { z } from 'zod/mini'

import type { PutCallRatio } from '../../../domain/chips'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { TAIFEX_OPENAPI, TAIFEX_SOURCE, taifexDate, taifexNumber, taifexLimiter } from './client'

// docs/research/data-sources.md §6.1
const ratioSchema = z.array(
  z.object({
    Date: z.string(),
    PutVolume: z.string(),
    CallVolume: z.string(),
    'PutCallVolumeRatio%': z.string(),
    PutOI: z.string(),
    CallOI: z.string(),
    'PutCallOIRatio%': z.string(),
  }),
)

export type PutCallRatioResponse = z.infer<typeof ratioSchema>
export { ratioSchema as putCallRatioSchema }

/** `"99.04"` percent → 0.9904, without float noise such as 0.9904000000000001. */
const ratio = (percent: string) => Number((taifexNumber(percent) / 100).toFixed(6))

/** Oldest first. */
export function normalizePutCallRatio(response: PutCallRatioResponse): PutCallRatio[] {
  try {
    return response
      .map((row) => ({
        date: taifexDate(row.Date),
        putVolume: taifexNumber(row.PutVolume),
        callVolume: taifexNumber(row.CallVolume),
        volumeRatio: ratio(row['PutCallVolumeRatio%']),
        putOpenInterest: taifexNumber(row.PutOI),
        callOpenInterest: taifexNumber(row.CallOI),
        openInterestRatio: ratio(row['PutCallOIRatio%']),
      }))
      .toSorted((a, b) => a.date.localeCompare(b.date))
  } catch (cause) {
    throw new SourceError('schema', TAIFEX_SOURCE, 'PutCallRatio has a non-numeric field', {
      cause,
    })
  }
}

/** TAIEX options put/call ratios for roughly the last month of trading days, oldest first. */
export async function fetchTaifexPutCallRatio(signal?: AbortSignal): Promise<PutCallRatio[]> {
  const response = await requestJson(`${TAIFEX_OPENAPI}/PutCallRatio`, ratioSchema, {
    source: TAIFEX_SOURCE,
    signal,
    limiter: taifexLimiter,
  })
  return normalizePutCallRatio(response)
}
