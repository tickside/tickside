import { z } from 'zod/mini'

import type { Flow, InstitutionalTotals } from '../../../domain/chips'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { TWSE_SOURCE, twseLimiter } from './client'

// docs/research/data-sources.md §4.1 (BFI82U)
const totalsSchema = z.object({
  stat: z.string(),
  date: z.optional(z.string()),
  data: z.optional(z.array(z.array(z.string()))),
})

export type InstitutionalTotalsResponse = z.infer<typeof totalsSchema>
export { totalsSchema as institutionalTotalsSchema }

/** TWSE's answer for a date it has nothing for: a holiday, or data not yet published. */
const NO_DATA = '沒有符合條件的資料'

const ROWS: Record<string, keyof Omit<InstitutionalTotals, 'date'>> = {
  '自營商(自行買賣)': 'dealerSelf',
  '自營商(避險)': 'dealerHedge',
  投信: 'trust',
  '外資及陸資(不含外資自營商)': 'foreign',
  外資自營商: 'foreignDealer',
  合計: 'total',
}

const amount = (text: string | undefined) => {
  const value = Number((text ?? '').replaceAll(',', ''))
  if (!text || !Number.isFinite(value)) {
    throw new SourceError('schema', TWSE_SOURCE, `BFI82U amount is not a number: ${text}`)
  }
  return value
}
const isoDate = (yyyymmdd: string) =>
  `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`

/** `null` when TWSE has no data for the date; throws when a known row is missing. */
export function normalizeInstitutionalTotals(
  response: InstitutionalTotalsResponse,
): InstitutionalTotals | null {
  if (response.stat.includes(NO_DATA)) return null
  if (response.stat !== 'OK' || !response.date || !/^\d{8}$/.test(response.date)) {
    throw new SourceError('upstream', TWSE_SOURCE, `BFI82U stat ${response.stat}`)
  }
  const flows: Partial<Record<keyof Omit<InstitutionalTotals, 'date'>, Flow>> = {}
  for (const [name, buy, sell, net] of response.data ?? []) {
    const key = name === undefined ? undefined : ROWS[name]
    if (key) flows[key] = { buy: amount(buy), sell: amount(sell), net: amount(net) }
  }
  const missing = Object.values(ROWS).filter((key) => !flows[key])
  const flow = (key: keyof typeof flows): Flow => {
    const value = flows[key]
    if (value) return value
    throw new SourceError('schema', TWSE_SOURCE, `BFI82U lacks rows: ${missing.join(', ')}`)
  }
  return {
    date: isoDate(response.date),
    foreign: flow('foreign'),
    foreignDealer: flow('foreignDealer'),
    trust: flow('trust'),
    dealerSelf: flow('dealerSelf'),
    dealerHedge: flow('dealerHedge'),
    total: flow('total'),
  }
}

/**
 * Whole-market institutional buy/sell in NT$ for a trading day (`YYYY-MM-DD`), or the latest
 * published day when `date` is omitted. `null` when TWSE has nothing for that date: a holiday,
 * or today's figures before they are published after the close.
 */
export async function fetchTwseInstitutionalTotals(
  date?: string,
  signal?: AbortSignal,
): Promise<InstitutionalTotals | null> {
  const day = date ? `&dayDate=${date.replaceAll('-', '')}` : ''
  const url = `https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day${day}&response=json`
  const response = await requestJson(url, totalsSchema, {
    source: TWSE_SOURCE,
    signal,
    limiter: twseLimiter,
  })
  return normalizeInstitutionalTotals(response)
}
