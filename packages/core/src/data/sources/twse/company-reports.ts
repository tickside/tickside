import type { $ZodType, output } from 'zod/v4/core'

import { requestJson } from '../../http/request'
import { balanceSchema, epsSchema, marginsSchema, normalizeReports } from '../company-reports'
import { TWSE_OPENAPI, TWSE_SOURCE, twseOpenapiLimiter } from './client'

/** 一般業, 證券期貨業 and 異業; banks and insurers keep other books. */
const KINDS = ['ci', 'bd', 'mim'] as const

const read = <S extends $ZodType>(
  list: string,
  schemaOf: (where: { source: string; list: string }) => S,
  signal?: AbortSignal,
): Promise<output<S>> =>
  requestJson(`${TWSE_OPENAPI}/opendata/${list}`, schemaOf({ source: TWSE_SOURCE, list }), {
    source: TWSE_SOURCE,
    signal,
    limiter: twseOpenapiLimiter,
    timeoutMs: 20_000,
  })

/** Every company's latest quarterly report (data-sources §20): five requests, some 2 MB. */
export async function fetchTwseReports(signal?: AbortSignal) {
  const [eps, margins, ...balances] = await Promise.all([
    read('t187ap14_L', epsSchema, signal),
    read('t187ap17_L', marginsSchema, signal),
    ...KINDS.map((kind) => read(`t187ap07_L_${kind}`, balanceSchema, signal)),
  ])
  return normalizeReports('tse', { eps, margins, balances: balances.flat() })
}
