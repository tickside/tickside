import { z } from 'zod/mini'

import { periodKey, type Candle, type CandlePeriod } from '../../../domain/candle'
import { TAIEX, venueOf, yahooLookup, type InstrumentId } from '../../../domain/instrument'
import { MARKETS, zonedClock } from '../../../domain/market'

import { isSourceError, SourceError } from '../../http/errors'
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
 * dropped. Bars with any missing OHLC value are dropped too (Yahoo pads gaps with nulls). Weekly
 * and monthly series keep one bar per period (see {@link mergeTrailingDay}).
 */
export function normalizeCharts(
  response: ChartResponse,
  lookup: ReadonlyMap<string, InstrumentId>,
  period?: CandlePeriod,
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
    result[id] =
      period === 'w' || period === 'm'
        ? mergeTrailingDay(candles, period, MARKETS[venueOf(id)].timeZone)
        : candles
  }
  return result
}

/**
 * US weekly and monthly series end with an extra bar for the latest day, stamped at its close,
 * inside the period the previous bar already covers (verified 2026-12-07: AAPL, MSFT and ^VIX
 * weekly 11-30 and 12-04 with the same close; Taiwan series do not do this). It is folded into
 * that period's bar: the high, low and close extend it; the volume stays the period's, since the
 * extra bar's volume is the day's alone. [Inference] During the US session the period bar may lag
 * the day, so its volume can be short by the day's trading.
 */
function mergeTrailingDay(bars: Candle[], period: 'w' | 'm', timeZone: string): Candle[] {
  const last = bars.at(-1)
  const previous = bars.at(-2)
  if (!last || !previous) return bars
  const key = (bar: Candle) =>
    periodKey(zonedClock(new Date(bar.time * 1000), timeZone).date, period)
  if (key(last) !== key(previous)) return bars
  return [
    ...bars.slice(0, -2),
    {
      ...previous,
      high: Math.max(previous.high, last.high),
      low: Math.min(previous.low, last.low),
      close: last.close,
    },
  ]
}

const MAX_SYMBOLS_PER_REQUEST = 50

/**
 * One symbol Yahoo does not know fails the whole request with a 404 [verified 2026-12-21: 2330
 * with 2314, delisted that day, is a 404; so is 2330 with 9999]. On the first 404 of a call, a
 * request for TAIEX tells whether Yahoo is up: if not, the call fails as it is and nothing is
 * learned. If it is, the failing batch is split in two until the unknown symbols stand alone;
 * those are left out of later batches for an hour, so a delisted stock in a watchlist costs the
 * extra requests once, not on every refresh.
 */
const UNKNOWN_FOR_MS = 60 * 60_000
const unknownUntil = new Map<string, number>()

/** Forgets the symbols Yahoo did not know; tests only. */
export function resetUnknownChartSymbols(): void {
  unknownUntil.clear()
}

const isNotFound = (error: unknown) =>
  isSourceError(error) && error.kind === 'http' && error.details.status === 404

const chartUrl = (symbols: readonly string[], period: CandlePeriod) =>
  `${YAHOO_RESOURCE}/FinanceChartService.ApacLibraCharts;period=${period};symbols=${encodeURIComponent(JSON.stringify(symbols))}`

interface CallState {
  period: CandlePeriod
  signal: AbortSignal | undefined
  timeoutMs: number | undefined
  /** Whether Yahoo answered the TAIEX check; unset until a 404 asks. */
  yahooUp?: boolean
  unknown: string[]
}

async function yahooIsUp(state: CallState): Promise<boolean> {
  state.yahooUp ??= await requestJson(
    chartUrl([...yahooLookup([TAIEX]).keys()], 'd'),
    chartResponseSchema,
    {
      source: YAHOO_SOURCE,
      signal: state.signal,
      limiter: yahooLimiter,
    },
  ).then(
    () => true,
    (error: unknown) => {
      if (isNotFound(error)) return false
      throw error
    },
  )
  return state.yahooUp
}

async function fetchChartBatch(
  lookup: Map<string, InstrumentId>,
  state: CallState,
): Promise<Partial<Record<InstrumentId, Candle[]>>> {
  try {
    const response = await requestJson(
      chartUrl([...lookup.keys()], state.period),
      chartResponseSchema,
      {
        source: YAHOO_SOURCE,
        signal: state.signal,
        timeoutMs: state.timeoutMs,
        limiter: yahooLimiter,
      },
    )
    return normalizeCharts(response, lookup, state.period)
  } catch (error) {
    if (!isNotFound(error) || !(await yahooIsUp(state))) throw error
    if (lookup.size === 1) {
      state.unknown.push(...lookup.keys())
      return {}
    }
    const entries = [...lookup]
    const half = Math.ceil(entries.length / 2)
    const first = await fetchChartBatch(new Map(entries.slice(0, half)), state)
    const second = await fetchChartBatch(new Map(entries.slice(half)), state)
    return { ...first, ...second }
  }
}

/**
 * OHLCV bars for several instruments (any venue), up to 50 per request.
 * Bar counts per period: docs/research/data-sources.md §2.1.
 *
 * An instrument Yahoo does not know (delisted, or never was) is left out of the result, as one
 * without bars is. When it knows none of `ids`, this fails with reason `unknown-instrument`.
 */
export async function fetchYahooCandles(
  ids: readonly InstrumentId[],
  period: CandlePeriod,
  signal?: AbortSignal,
  {
    timeoutMs,
    recheck = false,
  }: {
    timeoutMs?: number
    /** Asks also for those Yahoo did not know a moment ago. */
    recheck?: boolean
  } = {},
): Promise<Partial<Record<InstrumentId, Candle[]>>> {
  if (ids.length === 0) return {}
  const now = Date.now()
  if (recheck) for (const symbol of yahooLookup(ids).keys()) unknownUntil.delete(symbol)
  const known = [...yahooLookup(ids)].filter(([symbol]) => (unknownUntil.get(symbol) ?? 0) <= now)
  // 50 symbols per request is verified (data-sources.md §2.1); larger batches are untested.
  const result: Partial<Record<InstrumentId, Candle[]>> = {}
  const state: CallState = { period, signal, timeoutMs, unknown: [] }
  for (let i = 0; i < known.length; i += MAX_SYMBOLS_PER_REQUEST) {
    Object.assign(
      result,
      await fetchChartBatch(new Map(known.slice(i, i + MAX_SYMBOLS_PER_REQUEST)), state),
    )
  }
  for (const symbol of state.unknown) unknownUntil.set(symbol, now + UNKNOWN_FOR_MS)
  if (known.length === state.unknown.length) {
    throw new SourceError('http', YAHOO_SOURCE, `no chart for ${ids.join(', ')}`, {
      status: 404,
      reason: 'unknown-instrument',
    })
  }
  return result
}
