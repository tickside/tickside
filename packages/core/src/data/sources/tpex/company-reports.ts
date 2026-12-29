import type { $ZodType, output } from 'zod/v4/core'

import { requestJson } from '../../http/request'
import { balanceSchema, epsSchema, marginsSchema, normalizeReports } from '../company-reports'
import { TPEX_OPENAPI, TPEX_SOURCE, tpexLimiter } from './client'

/** 一般業 and 證券期貨業: TPEx has no 異業, whose table is a row of blanks (2026-12-29). */
const KINDS = ['ci', 'bd'] as const

const read = <S extends $ZodType>(
  list: string,
  schemaOf: (where: { source: string; list: string }) => S,
  signal?: AbortSignal,
): Promise<output<S>> =>
  requestJson(`${TPEX_OPENAPI}/${list}`, schemaOf({ source: TPEX_SOURCE, list }), {
    source: TPEX_SOURCE,
    signal,
    limiter: tpexLimiter,
    timeoutMs: 20_000,
  })

/** Every company's latest quarterly report (data-sources §20): four requests, some 2 MB. */
export async function fetchTpexReports(signal?: AbortSignal) {
  const [eps, margins, ...balances] = await Promise.all([
    read('mopsfin_t187ap14_O', epsSchema, signal),
    read('mopsfin_187ap17_O', marginsSchema, signal),
    ...KINDS.map((kind) => read(`mopsfin_t187ap07_O_${kind}`, balanceSchema, signal)),
  ])
  return normalizeReports('otc', { eps, margins, balances: balances.flat() })
}
