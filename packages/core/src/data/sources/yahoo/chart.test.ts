import { describe, expect, it } from 'vitest'

import { TAIEX, TX_NEAR, yahooLookup } from '../../../domain/instrument'

import futuresNight from '../../../../tests/fixtures/yahoo/chart-1m-fut-friday-night.json'
import fixture from '../../../../tests/fixtures/yahoo/chart-d.json'
import usMonthly from '../../../../tests/fixtures/yahoo/chart-m-us-aapl.json'
import usWeekly from '../../../../tests/fixtures/yahoo/chart-w-us-aapl.json'
import { chartResponseSchema, normalizeCharts } from './chart'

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
