import { z } from 'zod/mini'

import type { PriceLevel, Quote } from '../../../domain/quote'
import { fromMisChannel, toMisChannel, type InstrumentId } from '../../../domain/instrument'

import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { rowsOf } from '../../http/skipped-rows'
import { misLimiter, MIS_API, MIS_SOURCE } from './client'

// Field meanings: docs/research/data-sources.md §1.1
const misQuoteSchema = z.object({
  ex: z.string(),
  ch: z.string(),
  n: z.string(),
  z: z.optional(z.string()),
  y: z.optional(z.string()),
  o: z.optional(z.string()),
  h: z.optional(z.string()),
  l: z.optional(z.string()),
  v: z.optional(z.string()),
  u: z.optional(z.string()),
  w: z.optional(z.string()),
  a: z.optional(z.string()),
  b: z.optional(z.string()),
  f: z.optional(z.string()),
  g: z.optional(z.string()),
  pz: z.optional(z.string()),
  trade: z.optional(z.object({ z: z.optional(z.string()) })),
  tlong: z.optional(z.string()),
  // Trading date `YYYYMMDD`, and the after-hours odd-lot auction (盤後零股, §1.1).
  d: z.optional(z.string()),
  oz: z.optional(z.string()),
  ov: z.optional(z.string()),
  ob: z.optional(z.string()),
  oa: z.optional(z.string()),
  ot: z.optional(z.string()),
})

/**
 * MIS answers a code it does not know with a row of its own, empty but for `c: ""` (§1.1). That is
 * "no such instrument", not a row that cannot be read: alone, it would fail the whole response.
 */
const isUnknownCode = (row: unknown) =>
  typeof row === 'object' && row !== null && 'c' in row && row.c === ''

export const stockInfoResponseSchema = z.object({
  rtcode: z.string(),
  rtmessage: z.optional(z.string()),
  msgArray: z.optional(
    z.pipe(
      z.pipe(
        z.array(z.unknown()),
        z.transform((rows: unknown[]) => rows.filter((row) => !isUnknownCode(row))),
      ),
      rowsOf(misQuoteSchema, { source: MIS_SOURCE, list: 'msgArray' }),
    ),
  ),
})

export type StockInfoResponse = z.infer<typeof stockInfoResponseSchema>

/** MIS numbers are strings; `-`, empty and non-positive values all mean "no value". */
export function positive(value: string | undefined): number | null {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** A price of exactly 0 with a size is the market-order queue (data-sources.md §1.1). */
export function levels(prices = '', sizes = ''): PriceLevel[] {
  const sizeList = sizes.split('_')
  return prices.split('_').flatMap((p, i): PriceLevel[] => {
    const size = positive(sizeList[i])
    const price = positive(p)
    if (price !== null) return [{ price, size: size ?? 0 }]
    return p !== '' && Number(p) === 0 && size !== null ? [{ price: 'market', size }] : []
  })
}

export function normalizeStockInfo(response: StockInfoResponse): Record<InstrumentId, Quote> {
  const quotes: Record<InstrumentId, Quote> = {}
  for (const row of response.msgArray ?? []) {
    const id = fromMisChannel(row.ex, row.ch)
    const prevClose = positive(row.y)
    if (!id || prevClose === null) continue
    const bids = levels(row.b, row.g)
    const asks = levels(row.a, row.f)
    quotes[id] = {
      id,
      name: row.n,
      // In the continuous session `z` is usually "-"; `trade.z` is a real but possibly stale
      // trade (data-sources.md §1.1). `pz` is an auction's trial price, never a trade. No trade
      // yet today → null, never a trial, a bid or the previous close.
      price: positive(row.z) ?? positive(row.trade?.z),
      prevClose,
      open: positive(row.o),
      high: positive(row.h),
      low: positive(row.l),
      volume: positive(row.v),
      limitUp: positive(row.u),
      limitDown: positive(row.w),
      bids,
      asks,
      time: positive(row.tlong) ?? 0,
    }
  }
  return quotes
}

/**
 * Real-time quotes for many securities in one request.
 * Rate-limited through {@link misLimiter}; callers should batch ids rather than call per id.
 */
export async function fetchMisQuotes(
  ids: readonly InstrumentId[],
  signal?: AbortSignal,
): Promise<Record<InstrumentId, Quote>> {
  if (ids.length === 0) return {}
  const channels = ids.map(toMisChannel).join('|')
  const url = `${MIS_API}/getStockInfo.jsp?ex_ch=${encodeURIComponent(channels)}&json=1&delay=0&_=${Date.now()}`
  const response = await requestJson(url, stockInfoResponseSchema, {
    source: MIS_SOURCE,
    signal,
    limiter: misLimiter,
  })
  if (response.rtcode !== '0000') {
    throw new SourceError('upstream', MIS_SOURCE, `rtcode ${response.rtcode}`, { url })
  }
  return normalizeStockInfo(response)
}
