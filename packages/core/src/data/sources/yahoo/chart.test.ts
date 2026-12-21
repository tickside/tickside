import { afterEach, describe, expect, it, vi } from 'vitest'

import { TAIEX, TX_NEAR, yahooLookup } from '../../../domain/instrument'

import futuresNight from '../../../../tests/fixtures/yahoo/chart-1m-fut-friday-night.json'
import fixture from '../../../../tests/fixtures/yahoo/chart-d.json'
import usMonthly from '../../../../tests/fixtures/yahoo/chart-m-us-aapl.json'
import usWeekly from '../../../../tests/fixtures/yahoo/chart-w-us-aapl.json'
import type { InstrumentId } from '../../../domain/instrument'
import type * as RateLimiter from '../../http/rate-limiter'
import {
  chartResponseSchema,
  fetchYahooCandles,
  normalizeCharts,
  resetUnknownChartSymbols,
} from './chart'

describe('normalizeCharts (recorded daily bars 2026-12-03)', () => {
  const charts = normalizeCharts(
    chartResponseSchema.parse(fixture),
    yahooLookup(['tse:2330', TAIEX]),
  )

  it('returns one series per requested symbol, keyed by canonical id', () => {
    expect(Object.keys(charts).toSorted()).toEqual(['tse:2330', TAIEX].toSorted())
  })

  it('drops symbols that were not requested', () => {
    const only = normalizeCharts(chartResponseSchema.parse(fixture), yahooLookup([TAIEX]))
    expect(Object.keys(only)).toEqual([TAIEX])
  })

  it('keeps full OHLCV in chronological order', () => {
    const bars = charts['tse:2330']!
    expect(bars).toHaveLength(361)
    for (const bar of bars) {
      expect(bar.low).toBeLessThanOrEqual(Math.min(bar.open, bar.close))
      expect(bar.high).toBeGreaterThanOrEqual(Math.max(bar.open, bar.close))
    }
    expect(bars.every((bar, i) => i === 0 || bar.time > bars[i - 1]!.time)).toBe(true)
  })
})

describe('normalizeCharts gaps', () => {
  it('drops bars with any missing OHLC value instead of inventing prices', () => {
    const charts = normalizeCharts(
      [
        {
          symbol: '2330.TW',
          chart: {
            timestamp: [1, 2, 3],
            indicators: {
              quote: [
                {
                  open: [10, null, 12],
                  high: [11, 11, 13],
                  low: [9, 9, 11],
                  close: [10.5, 10, 12.5],
                  volume: [100, 200, null],
                },
              ],
            },
          },
        },
      ],
      yahooLookup(['tse:2330']),
    )
    expect(charts['tse:2330']).toEqual([
      { time: 1, open: 10, high: 11, low: 9, close: 10.5, volume: 100 },
      { time: 3, open: 12, high: 13, low: 11, close: 12.5, volume: 0 },
    ])
  })
})

describe('normalizeCharts futures volume (recorded 1m night bars)', () => {
  it('converts Yahoo’s thousands of contracts to contracts (口), the unit quotes use', () => {
    // Verified 2026-12-07 11:37: WTX& daily volume 99.44 while the quote's volume was 99,442 口.
    const series = normalizeCharts(chartResponseSchema.parse(futuresNight), yahooLookup([TX_NEAR]))
    expect(series[TX_NEAR]!.slice(0, 3).map((bar) => bar.volume)).toEqual([412, 147, 95])
  })
})

const etDate = (bar: { time: number }) =>
  new Date(bar.time * 1000).toLocaleDateString('sv-SE', { timeZone: 'America/New_York' })

describe('normalizeCharts weekly and monthly (recorded US 2026-12-07)', () => {
  const lookup = yahooLookup(['us:AAPL'])

  it("folds Yahoo's extra latest-day bar into the week it belongs to", () => {
    const raw = chartResponseSchema.parse(usWeekly)
    expect(raw[0]!.chart.timestamp).toHaveLength(6)
    const bars = normalizeCharts(raw, lookup, 'w')['us:AAPL']!
    expect(bars).toHaveLength(5)
    // Week of 11-30: the period bar's open and volume, the day bar's low (344.27 > 343.72 kept).
    expect(etDate(bars.at(-1)!)).toBe('2026-11-30')
    expect(bars.at(-1)).toMatchObject({
      open: 359.05,
      low: 343.72,
      close: 345.87,
      volume: 199_400_800,
    })
    expect(etDate(bars.at(-2)!)).toBe('2026-11-23')
  })

  it('does the same for the month, and leaves daily series alone', () => {
    const bars = normalizeCharts(chartResponseSchema.parse(usMonthly), lookup, 'm')['us:AAPL']!
    expect(bars.map(etDate).slice(-2)).toEqual(['2026-11-01', '2026-12-01'])
    const unmerged = normalizeCharts(chartResponseSchema.parse(usMonthly), lookup, 'd')['us:AAPL']!
    expect(unmerged).toHaveLength(6)
  })
})

vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

/**
 * Yahoo's chart as it answers a batch: one symbol it does not know (`unknown`) fails the whole
 * request with a 404 [verified 2026-12-21]; `status` fails every request, TAIEX's too.
 */
function serveCharts({ unknown = [] as string[], status = 0 } = {}) {
  const asked: string[][] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const symbols: string[] = JSON.parse(
        decodeURIComponent(url.slice(url.indexOf('symbols=') + 8)),
      )
      asked.push(symbols)
      if (status || symbols.some((s) => unknown.includes(s))) {
        return new Response('{"message":"request failed"}', { status: status || 404 })
      }
      return new Response(JSON.stringify(symbols.map((symbol) => ({ ...fixture[0], symbol }))))
    }),
  )
  return asked
}

const ids = (...codes: string[]) => codes.map((code) => `tse:${code}` as InstrumentId)
const symbols = (...codes: string[]) => codes.map((code) => `${code}.TW`)

describe('fetchYahooCandles: a symbol Yahoo does not know', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    resetUnknownChartSymbols()
  })

  it('checks Yahoo is up, keeps the rest of the batch, and leaves the unknown one out after', async () => {
    const asked = serveCharts({ unknown: ['2314.TW'] })
    const bars = await fetchYahooCandles(ids('2330', '2314', '2317', '2454'), 'd')
    expect(Object.keys(bars).toSorted()).toEqual(['tse:2317', 'tse:2330', 'tse:2454'])
    expect(bars['tse:2330']!.length).toBeGreaterThan(0)
    // The batch, TAIEX once, the halves, then the half holding 2314 split once more.
    expect(asked).toEqual([
      symbols('2330', '2314', '2317', '2454'),
      ['^TWII'],
      symbols('2330', '2314'),
      symbols('2330'),
      symbols('2314'),
      symbols('2317', '2454'),
    ])

    asked.length = 0
    await fetchYahooCandles(ids('2330', '2314', '2317'), '1m')
    expect(asked).toEqual([symbols('2330', '2317')])
  })

  it('learns every unknown symbol of a long list at once, however many', async () => {
    const codes = Array.from({ length: 40 }, (_, i) => String(1300 + i))
    const delisted = symbols('1301', '1310', '1320', '1339')
    serveCharts({ unknown: delisted })
    const bars = await fetchYahooCandles(ids(...codes), 'd')
    expect(Object.keys(bars)).toHaveLength(36)
    const asked = serveCharts({ unknown: delisted })
    await fetchYahooCandles(ids(...codes), 'd')
    expect(asked).toHaveLength(1)
  })

  it('fails as not known, without a request, when none of the instruments is known', async () => {
    const asked = serveCharts({ unknown: ['1589.TW'] })
    const notKnown = { kind: 'http', details: { status: 404, reason: 'unknown-instrument' } }
    await expect(fetchYahooCandles(ids('1589'), 'd')).rejects.toMatchObject(notKnown)
    expect(asked).toEqual([symbols('1589'), ['^TWII']])
    asked.length = 0
    await expect(fetchYahooCandles(ids('1589'), '1m')).rejects.toMatchObject(notKnown)
    expect(asked).toEqual([])
  })

  it('asks again after an hour: a symbol may come back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    serveCharts({ unknown: ['1590.TW'] })
    await fetchYahooCandles(ids('2330', '1590'), 'd')
    vi.setSystemTime(Date.now() + 61 * 60_000)
    const asked = serveCharts()
    expect(Object.keys(await fetchYahooCandles(ids('2330', '1590'), 'd'))).toHaveLength(2)
    expect(asked).toEqual([symbols('2330', '1590')])
  })

  it('takes a 404 TAIEX shares for Yahoo failing: fails as it is, learns nothing', async () => {
    const codes = ['1101', '1102', '1103']
    const down = serveCharts({ status: 404 })
    const error = await fetchYahooCandles(ids(...codes), 'd').catch((e: unknown) => e)
    expect(error).toMatchObject({ kind: 'http', details: { status: 404 } })
    expect(error).not.toMatchObject({ details: { reason: 'unknown-instrument' } })
    // No splitting: the TAIEX check said Yahoo is down.
    expect(down).toEqual([symbols(...codes), ['^TWII']])
    // A single instrument too: a passing 404 must not hide it for an hour.
    await expect(fetchYahooCandles(ids('2330'), 'd')).rejects.toMatchObject({
      details: { status: 404 },
    })

    const asked = serveCharts()
    expect(Object.keys(await fetchYahooCandles(ids('2330', ...codes), 'd'))).toHaveLength(4)
    expect(asked).toEqual([symbols('2330', ...codes)])
  })

  it('does not split a batch on other failures', async () => {
    const asked = serveCharts({ status: 503 })
    await expect(fetchYahooCandles(ids('1201', '1203'), 'd')).rejects.toMatchObject({
      details: { status: 503 },
    })
    expect(asked).toHaveLength(1)
  })
})
