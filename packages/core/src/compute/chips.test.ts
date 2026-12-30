import { describe, expect, it } from 'vitest'

import type { ShareholderDistribution, StockBrokerDay, StockMarginDay } from '../domain/chips'
import {
  brokerConcentration,
  brokerTotals,
  changeOver,
  holderConcentration,
  netStreak,
  sumLast,
  summarizeMargin,
  volumesByTaipeiDate,
  latestForeignHolding,
} from './chips'

describe('netStreak', () => {
  it('counts the run of same-signed days that ends at the last day', () => {
    expect(netStreak([5, -3, 2, 4])).toBe(2)
    expect(netStreak([1, -2, -1, -7])).toBe(-3)
    expect(netStreak([3, 3, 3])).toBe(3)
  })

  it('treats a flat day as ending the run', () => {
    expect(netStreak([4, 0, 2])).toBe(1)
    expect(netStreak([4, 2, 0])).toBe(0)
    expect(netStreak([])).toBe(0)
  })
})

describe('sumLast and changeOver', () => {
  it('needs enough history instead of guessing', () => {
    expect(sumLast([1, 2, 3, 4, 5, 6], 5)).toBe(20)
    expect(sumLast([1, 2], 5)).toBeNull()
    // Change over 2 days: last value against the value two days earlier.
    expect(changeOver([10, 12, 15, 11], 2)).toBe(-1)
    expect(changeOver([10, 12], 2)).toBeNull()
  })
})

const day = (date: string, margin: number, short: number): StockMarginDay => ({
  date,
  margin: { buy: 0, sell: 0, repay: 0, balance: margin, limit: 1000 },
  short: { buy: 0, sell: 0, repay: 0, balance: short, limit: 1000 },
  offset: 0,
  lending: { sell: 0, repay: 0, balance: 0 },
})

describe('summarizeMargin', () => {
  it('reports the short-to-margin ratio and usage as ratios', () => {
    const summary = summarizeMargin([day('2026-12-03', 400, 10), day('2026-12-04', 500, 25)])
    expect(summary).toMatchObject({
      date: '2026-12-04',
      marginBalance: 500,
      marginUsage: 0.5,
      shortToMargin: 0.05,
      marginChange5: null,
    })
  })
})

describe('holderConcentration', () => {
  // 2330 on 2026-12-04, from TDCC's CSV: [holders, ratio %] for levels 1–15.
  const brackets: [number, number][] = [
    [2_755_319, 1.26],
    [481_783, 3.55],
    [55_553, 1.52],
    [18_185, 0.85],
    [8498, 0.57],
    [8035, 0.75],
    [3718, 0.49],
    [2119, 0.36],
    [4131, 1.1],
    [2062, 1.11],
    [1317, 1.41],
    [588, 1.09],
    [344, 0.91],
    [218, 0.75],
    [1469, 84.17],
  ]
  const tsmc: ShareholderDistribution = {
    date: '2026-12-04',
    levels: brackets.map(([holders, percent], i) => ({
      level: i + 1,
      holders,
      shares: 0,
      ratio: percent / 100,
    })),
    totalHolders: 3_343_339,
    totalShares: 25_932_370_067,
  }

  it('groups TDCC brackets into the lot thresholds people quote', () => {
    const result = holderConcentration(tsmc)
    // Over 1,000 lots is level 15 alone: Yahoo shows the same 1,469 holders and 84.17 %.
    expect(result.over1000Lots).toEqual({ holders: 1469, ratio: 0.8417 })
    expect(result.over400Lots).toEqual({ holders: 588 + 344 + 218 + 1469, ratio: 0.8692 })
    expect(result.upTo10Lots).toEqual({ holders: 2_755_319 + 481_783 + 55_553, ratio: 0.0633 })
  })
})

const flow = (name: string, net: number) => ({
  name,
  buy: Math.max(net, 0),
  sell: Math.max(-net, 0),
  net,
})

describe('brokerConcentration and brokerTotals', () => {
  const days: StockBrokerDay[] = [
    { date: '2026-12-03', topBuyers: [flow('A', 300)], topSellers: [flow('B', -100)], net: 200 },
    { date: '2026-12-04', topBuyers: [flow('B', 50)], topSellers: [flow('A', -2256)], net: -2206 },
  ]
  const volumes = new Map([
    ['2026-12-03', 20_000],
    ['2026-12-04', 26_667],
  ])

  it("matches Yahoo's one-day rate with a sign, and pools days by volume", () => {
    // 2330 on 12/04: |−2,206| ÷ 26,667 = 0.0827, Yahoo's tradeVolumeRate.
    expect(brokerConcentration(days, volumes, 1)).toBe(-0.082724)
    expect(brokerConcentration(days, volumes, 2)).toBe(Number((-2006 / 46_667).toFixed(6)))
    expect(brokerConcentration(days, volumes, 3)).toBeNull()
    expect(brokerConcentration(days, new Map([['2026-12-04', 26_667]]), 2)).toBeNull()
  })

  it('totals each branch over the days it ranked, buyers first', () => {
    expect(brokerTotals(days)).toEqual([
      { name: 'B', net: -50, days: 2 },
      { name: 'A', net: -1956, days: 2 },
    ])
  })
})

describe('volumesByTaipeiDate', () => {
  it("reads Yahoo's Taipei-midnight stamps as the Taipei date, not the UTC one", () => {
    const bar = {
      time: Date.parse('2026-12-03T16:00:00Z') / 1000,
      open: 1,
      high: 1,
      low: 1,
      close: 1,
    }
    expect(volumesByTaipeiDate([{ ...bar, volume: 26_667 }])).toEqual(
      new Map([['2026-12-04', 26_667]]),
    )
  })
})

const holdingOn = (date: string, foreignHolding: number | null) => ({ date, foreignHolding })
describe('latestForeignHolding', () => {
  it('is of the latest day that has one, against the trading day before it', () => {
    const days = [
      holdingOn('2026-12-03', 0.5),
      holdingOn('2026-12-04', 0.75),
      holdingOn('2026-12-07', null),
    ]
    expect(latestForeignHolding(days)).toEqual({ ratio: 0.75, date: '2026-12-04', change: 0.25 })
  })

  it('has no change to tell where the day before has none', () => {
    const days = [
      holdingOn('2026-12-02', 0.5),
      holdingOn('2026-12-03', null),
      holdingOn('2026-12-04', 0.75),
    ]
    expect(latestForeignHolding(days)?.change).toBeNull()
    expect(latestForeignHolding([holdingOn('2026-12-04', 0)])).toMatchObject({
      ratio: 0,
      change: null,
    })
    expect(latestForeignHolding([holdingOn('2026-12-04', null)])).toBeNull()
  })
})
