import { z } from 'zod/mini'

import type { Candle, CandlePeriod } from '../../../domain/candle'
import { venueOf, yahooLookup, type InstrumentId } from '../../../domain/instrument'

import { requestJson } from '../../http/request'
import { YAHOO_RESOURCE, YAHOO_SOURCE, yahooLimiter } from './client'

const nullableNumbers = z.array(z.nullable(z.number()))

const chartSchema = z.object({
  symbol: z.string(),
  chart: z.object({
    timestamp: z.optional(z.array(z.number())),
    indicators: z.object({
      quote: z.array(
        z.object({
          open: nullableNumbers,
          high: nullableNumbers,
          low: nullableNumbers,
          close: nullableNumbers,
          volume: nullableNumbers,
        }),
      ),
    }),
  }),
})

export const chartResponseSchema = z.array(chartSchema)

export type ChartResponse = z.infer<typeof chartResponseSchema>

/**
 * Keys series by the requested ids (`lookup` from {@link yahooLookup}); unrequested symbols are
 * dropped. Bars with any missing OHLC value are dropped too (Yahoo pads gaps with nulls).
 */
export function normalizeCharts(
  response: ChartResponse,
  lookup: ReadonlyMap<string, InstrumentId>,
): Partial<Record<InstrumentId, Candle[]>> {
  const result: Partial<Record<InstrumentId, Candle[]>> = {}
  for (const { symbol, chart } of response) {
    const id = lookup.get(symbol)
    if (!id) continue
    const quote = chart.indicators.quote[0]
    // Futures bars count thousands of contracts; quotes and the market table use 口
    // (data-sources.md §2.1, verified 2026-12-07). Other venues already match their unit.
    const toUnit = venueOf(id) === 'fut' ? (v: number) => Math.round(v * 1000) : (v: number) => v
    const candles: Candle[] = []
    ;(chart.timestamp ?? []).forEach((time, i) => {
      const open = quote?.open[i]
      const high = quote?.high[i]
      const low = quote?.low[i]
      const close = quote?.close[i]
      if (open == null || high == null || low == null || close == null) return
      candles.push({ time, open, high, low, close, volume: toUnit(quote?.volume[i] ?? 0) })
    })
    result[id] = candles
  }
  return result
}

const MAX_SYMBOLS_PER_REQUEST = 50

/**
 * OHLCV bars for several instruments (any venue), up to 50 per request.
 * Bar counts per period: docs/research/data-sources.md §2.1.
 */
export async function fetchYahooCandles(
  ids: readonly InstrumentId[],
  period: CandlePeriod,
  signal?: AbortSignal,
): Promise<Partial<Record<InstrumentId, Candle[]>>> {
  if (ids.length === 0) return {}
  // 50 symbols per request is verified (data-sources.md §2.1); larger batches are untested.
  const result: Partial<Record<InstrumentId, Candle[]>> = {}
  for (let i = 0; i < ids.length; i += MAX_SYMBOLS_PER_REQUEST) {
    const lookup = yahooLookup(ids.slice(i, i + MAX_SYMBOLS_PER_REQUEST))
    const symbols = encodeURIComponent(JSON.stringify([...lookup.keys()]))
    const url = `${YAHOO_RESOURCE}/FinanceChartService.ApacLibraCharts;period=${period};symbols=${symbols}`
    const response = await requestJson(url, chartResponseSchema, {
      source: YAHOO_SOURCE,
      signal,
      limiter: yahooLimiter,
    })
    Object.assign(result, normalizeCharts(response, lookup))
  }
  return result
}
