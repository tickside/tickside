import { z } from 'zod/mini'

import { parseInstrumentId, type InstrumentId } from '../../../domain/instrument'
import type { PriceLevel, Quote } from '../../../domain/quote'

import { createRateLimiter, sharedLimiterStore } from '../../http/rate-limiter'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { TAIFEX_SOURCE } from './client'

export const TAIFEX_MIS_QUOTES = 'https://mis.taifex.com.tw/futures/api/getQuoteList'

/** mis.taifex.com.tw is a separate host; asked only in the 13:45–15:00 futures gap. */
export const taifexMisLimiter = createRateLimiter({
  limit: 4,
  windowMs: 5_000,
  store: sharedLimiterStore('tickside:limiter:taifex-mis'),
})

/** The trading session a quote list covers: `MarketType` `0` and `1` (verified 2026-12-08). */
export type FuturesSession = 'day' | 'night'

/** Yahoo's continuous futures codes (directory.ts) to TAIFEX product ids (verified 2026-12-08). */
const PRODUCT: Readonly<Record<string, string>> = {
  WTX: 'TXF',
  WMT: 'MXF',
  WTM: 'TMF',
  WTE: 'EXF',
  WTF: 'FXF',
  WXI: 'XIF',
  WGT: 'GTF',
}

// Every field is a string; `""` and `"0.00"` both mean "none".
const text = z.optional(z.nullable(z.string()))
const quoteListSchema = z.object({
  RtCode: z.string(),
  RtData: z.object({
    QuoteList: z.array(
      z.object({
        SymbolID: z.string(),
        DispCName: text,
        CLastPrice: text,
        CRefPrice: text,
        COpenPrice: text,
        CHighPrice: text,
        CLowPrice: text,
        CTotalVolume: text,
        CCeilPrice: text,
        CFloorPrice: text,
        CBidPrice1: text,
        CBidSize1: text,
        CAskPrice1: text,
        CAskSize1: text,
        CDate: text,
        CTime: text,
      }),
    ),
  }),
})
export { quoteListSchema as taifexQuoteListSchema }

function positive(value: string | null | undefined): number | null {
  const n = Number((value ?? '').replaceAll(',', ''))
  return value && Number.isFinite(n) && n > 0 ? n : null
}

function level(price: string | null | undefined, size: string | null | undefined): PriceLevel[] {
  const p = positive(price)
  return p === null ? [] : [{ price: p, size: positive(size) ?? 0 }]
}

/**
 * `CDate` + `CTime` in Taipei. [推論] The night session keeps the date it opened on (16:51 on
 * 12/08 read `20261208` / `165145`), so a night time before 15:00 is after midnight, the next day.
 */
function tradeTime(
  date: string | null | undefined,
  time: string | null | undefined,
  session: FuturesSession,
): number {
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(date ?? '')
  const t = /^(\d{2})(\d{2})(\d{2})$/.exec(time ?? '')
  if (!d || !t) return 0
  const ms = Date.parse(`${d[1]}-${d[2]}-${d[3]}T${t[1]}:${t[2]}:${t[3]}+08:00`)
  if (!Number.isFinite(ms)) return 0
  return session === 'night' && `${t[1]}${t[2]}${t[3]}` < '150000' ? ms + 86_400_000 : ms
}

/**
 * The monthly contracts of one product, nearest expiry first, as quotes for the continuous ids
 * (`&` near month, `@` next month). The list also has the spot index (`TXF-S`) and, for some
 * products, weekly contracts (`MX2L6-F`): only `{product}{month}{year}-F|M` rows are months.
 */
export function normalizeTaifexQuoteList(
  response: z.infer<typeof quoteListSchema>,
  ids: readonly InstrumentId[],
  session: FuturesSession,
): Record<InstrumentId, Quote> {
  const result: Record<InstrumentId, Quote> = {}
  for (const id of ids) {
    const { code } = parseInstrumentId(id)
    const product = PRODUCT[code.slice(0, -1)]
    const index = code.endsWith('&') ? 0 : code.endsWith('@') ? 1 : -1
    if (!product || index < 0) continue
    const monthly = new RegExp(`^${product}[A-L]\\d-[FM]$`)
    const row = response.RtData.QuoteList.filter((r) => monthly.test(r.SymbolID))[index]
    const prevClose = positive(row?.CRefPrice)
    if (!row || prevClose === null) continue
    result[id] = {
      id,
      name: row.DispCName ?? code,
      price: positive(row.CLastPrice),
      prevClose,
      open: positive(row.COpenPrice),
      high: positive(row.CHighPrice),
      low: positive(row.CLowPrice),
      volume: positive(row.CTotalVolume),
      limitUp: positive(row.CCeilPrice),
      limitDown: positive(row.CFloorPrice),
      bids: level(row.CBidPrice1, row.CBidSize1),
      asks: level(row.CAskPrice1, row.CAskSize1),
      time: tradeTime(row.CDate, row.CTime, session),
    }
  }
  return result
}

/** Whether TAIFEX MIS can quote this id: a near- or next-month continuous future. */
export function hasTaifexQuote(id: InstrumentId): boolean {
  const { venue, code } = parseInstrumentId(id)
  return venue === 'fut' && PRODUCT[code.slice(0, -1)] !== undefined && /[&@]$/.test(code)
}

/** Quotes for continuous futures from TAIFEX's own quote page, one request per product. */
export async function fetchTaifexMisQuotes(
  ids: readonly InstrumentId[],
  session: FuturesSession,
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<Record<InstrumentId, Quote>> {
  const byProduct = new Map<string, InstrumentId[]>()
  for (const id of ids.filter(hasTaifexQuote)) {
    const product = PRODUCT[parseInstrumentId(id).code.slice(0, -1)]!
    byProduct.set(product, [...(byProduct.get(product) ?? []), id])
  }
  const parts = await Promise.all(
    [...byProduct].map(async ([product, group]) => {
      const body = JSON.stringify({
        MarketType: session === 'day' ? '0' : '1',
        SymbolType: 'F',
        KindID: '1',
        CID: product,
        ExpireMonth: '',
        RowSize: '全部',
        PageNo: '',
        SortColumn: '',
        AscDesc: 'A',
      })
      const response = await requestJson(TAIFEX_MIS_QUOTES, quoteListSchema, {
        source: TAIFEX_SOURCE,
        signal,
        timeoutMs,
        limiter: taifexMisLimiter,
        init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
      })
      if (response.RtCode !== '0') {
        throw new SourceError('upstream', TAIFEX_SOURCE, `RtCode ${response.RtCode}`, {
          url: TAIFEX_MIS_QUOTES,
        })
      }
      return normalizeTaifexQuoteList(response, group, session)
    }),
  )
  return Object.assign({}, ...parts)
}
