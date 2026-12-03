import { z } from 'zod/mini'

import type { Candle, CandlePeriod } from '@/domain/candle'
import { fromYahooSymbol, toYahooSymbol, type SecurityId } from '@/domain/symbol'

import { requestJson } from '../../http/request'
import { YAHOO_RESOURCE, YAHOO_SOURCE } from './client'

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

/** Drops bars with any missing OHLC value (Yahoo pads gaps with nulls). */
export function normalizeCharts(response: ChartResponse): Partial<Record<SecurityId, Candle[]>> {
  const result: Partial<Record<SecurityId, Candle[]>> = {}
  for (const { symbol, chart } of response) {
    const id = fromYahooSymbol(symbol)
    if (!id) continue
    const quote = chart.indicators.quote[0]
    const candles: Candle[] = []
    ;(chart.timestamp ?? []).forEach((time, i) => {
      const open = quote?.open[i]
      const high = quote?.high[i]
      const low = quote?.low[i]
      const close = quote?.close[i]
      if (open == null || high == null || low == null || close == null) return
      candles.push({ time, open, high, low, close, volume: quote?.volume[i] ?? 0 })
    })
    result[id] = candles
  }
  return result
}

/**
 * OHLCV bars for several securities in one request.
 * Each period returns at most ~361 bars (docs/research/data-sources.md §2.1).
 */
export async function fetchYahooCandles(
  ids: readonly SecurityId[],
  period: CandlePeriod,
  signal?: AbortSignal,
): Promise<Partial<Record<SecurityId, Candle[]>>> {
  if (ids.length === 0) return {}
  const symbols = encodeURIComponent(JSON.stringify(ids.map(toYahooSymbol)))
  const url = `${YAHOO_RESOURCE}/FinanceChartService.ApacLibraCharts;period=${period};symbols=${symbols}`
  const response = await requestJson(url, chartResponseSchema, { source: YAHOO_SOURCE, signal })
  return normalizeCharts(response)
}
