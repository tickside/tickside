import { z } from 'zod/mini'

import type { Flow, StockInstitutionalDay, StockMarginDay } from '../../../domain/chips'
import { toYahooSymbol, venueOf, type InstrumentId } from '../../../domain/instrument'
import { SourceError } from '../../http/errors'
import { requestJson } from '../../http/request'
import { rawNumber, YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

// docs/research/data-sources.md §11. One stock per request, newest day first, at most 210 days.
// Volumes are `…VolK`: thousands of shares, i.e. lots (張), matching TWSE T86 / MI_MARGN.

/** Yahoo's cap on `limit` for both resources [verified 2026-12-07: 500 is refused]. */
export const CHIP_HISTORY_MAX_DAYS = 210

const value = z.optional(z.nullable(z.union([z.number(), z.string()])))

const tradesSchema = z.object({
  list: z.array(
    z.object({
      date: z.string(),
      foreignBuyVolK: value,
      foreignSellVolK: value,
      foreignDiffVolK: value,
      investmentTrustBuyVolK: value,
      investmentTrustSellVolK: value,
      investmentTrustDiffVolK: value,
      dealerBuyVolK: value,
      dealerSellVolK: value,
      dealerDiffVolK: value,
      totalBuyVolK: value,
      totalSellVolK: value,
      totalDiffVolK: value,
      foreignHoldPercent: value,
    }),
  ),
})
export { tradesSchema as yahooTradesSchema }

const creditsSchema = z.object({
  data: z.object({
    result: z.object({
      credits: z.array(
        z.object({
          date: z.string(),
          financingBuyVolK: value,
          financingSellVolK: value,
          financingPaybackVolK: value,
          financingTotalVolK: value,
          financingLimitVolK: value,
          shortBuyVolK: value,
          shortSellVolK: value,
          shortRepayVolK: value,
          shortTotalVolK: value,
          shortLimitVolK: value,
          dayTradingVolK: value,
          lendingSellVolK: value,
          lendingRepayVolK: value,
          lendingTotalVolK: value,
        }),
      ),
    }),
  }),
})
export { creditsSchema as yahooCreditsSchema }

const lots = (field: z.infer<typeof value>, name: string): number => {
  const n = rawNumber(field ?? null)
  if (n === null) throw new SourceError('schema', YAHOO_SOURCE, `chips: ${name} is not a number`)
  return n
}

/** `"2026-12-04T00:00:00+08:00"` → `"2026-12-04"` (Taipei date as Yahoo writes it). */
const day = (iso: string) => {
  const date = iso.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new SourceError('schema', YAHOO_SOURCE, `chips: unexpected date ${iso}`)
  }
  return date
}

/** Oldest first. */
export function normalizeTrades(response: z.infer<typeof tradesSchema>): StockInstitutionalDay[] {
  return response.list
    .map((row) => {
      const flow = (
        prefix: string,
        buy: typeof row.foreignBuyVolK,
        sell: typeof buy,
        net: typeof buy,
      ): Flow => ({
        buy: lots(buy, `${prefix}Buy`),
        sell: lots(sell, `${prefix}Sell`),
        net: lots(net, `${prefix}Diff`),
      })
      const holding = rawNumber(row.foreignHoldPercent ?? null)
      return {
        date: day(row.date),
        foreign: flow('foreign', row.foreignBuyVolK, row.foreignSellVolK, row.foreignDiffVolK),
        trust: flow(
          'investmentTrust',
          row.investmentTrustBuyVolK,
          row.investmentTrustSellVolK,
          row.investmentTrustDiffVolK,
        ),
        dealer: flow('dealer', row.dealerBuyVolK, row.dealerSellVolK, row.dealerDiffVolK),
        total: flow('total', row.totalBuyVolK, row.totalSellVolK, row.totalDiffVolK),
        foreignHolding: holding === null ? null : holding / 100,
      }
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

/** Oldest first. */
export function normalizeCredits(response: z.infer<typeof creditsSchema>): StockMarginDay[] {
  return response.data.result.credits
    .map((row) => ({
      date: day(row.date),
      margin: {
        buy: lots(row.financingBuyVolK, 'financingBuy'),
        sell: lots(row.financingSellVolK, 'financingSell'),
        repay: lots(row.financingPaybackVolK, 'financingPayback'),
        balance: lots(row.financingTotalVolK, 'financingTotal'),
        limit: lots(row.financingLimitVolK, 'financingLimit'),
      },
      short: {
        buy: lots(row.shortBuyVolK, 'shortBuy'),
        sell: lots(row.shortSellVolK, 'shortSell'),
        repay: lots(row.shortRepayVolK, 'shortRepay'),
        balance: lots(row.shortTotalVolK, 'shortTotal'),
        limit: lots(row.shortLimitVolK, 'shortLimit'),
      },
      offset: lots(row.dayTradingVolK, 'dayTrading'),
      lending: {
        sell: lots(row.lendingSellVolK, 'lendingSell'),
        repay: lots(row.lendingRepayVolK, 'lendingRepay'),
        balance: lots(row.lendingTotalVolK, 'lendingTotal'),
      },
    }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

function chipUrl(resource: string, id: InstrumentId, days: number): string {
  const venue = venueOf(id)
  if (venue !== 'tse' && venue !== 'otc') {
    throw new RangeError(`chip data exists only for Taiwan securities, not ${id}`)
  }
  const limit = Math.min(Math.max(1, Math.trunc(days)), CHIP_HISTORY_MAX_DAYS)
  const symbol = encodeURIComponent(toYahooSymbol(id))
  return `${YAHOO_RESOURCE}/StockServices.${resource};limit=${limit};period=day;symbol=${symbol}`
}

/** A Taiwan security's daily institutional trading for the last `days` trading days, oldest first. */
export async function fetchYahooInstitutionalHistory(
  id: InstrumentId,
  days: number,
  signal?: AbortSignal,
): Promise<StockInstitutionalDay[]> {
  const response = await requestJson(chipUrl('tradesWithQuoteStats', id, days), tradesSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeTrades(response)
}

/** A Taiwan security's daily margin, short and lending balances, oldest first. */
export async function fetchYahooMarginHistory(
  id: InstrumentId,
  days: number,
  signal?: AbortSignal,
): Promise<StockMarginDay[]> {
  const response = await requestJson(chipUrl('creditsWithQuoteStats', id, days), creditsSchema, {
    source: YAHOO_SOURCE,
    signal,
    limiter: yahooLimiter,
  })
  return normalizeCredits(response)
}
