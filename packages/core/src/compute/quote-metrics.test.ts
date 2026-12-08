import { describe, expect, it } from 'vitest'

import type { Quote } from '../domain/quote'

import {
  amplitude,
  basis,
  bidAskRatio,
  limitState,
  premiumToNav,
  volumeVsPrevious,
} from './quote-metrics'

const quote = (overrides: Partial<Quote>): Quote => ({
  id: 'tse:2330',
  name: '台積電',
  price: 100,
  prevClose: 100,
  open: 99,
  high: 103,
  low: 98,
  volume: 1,
  limitUp: 110,
  limitDown: 90,
  bids: [],
  asks: [],
  time: 0,
  ...overrides,
})

describe('amplitude', () => {
  it('is the day range over the previous close', () => {
    expect(amplitude(quote({}))).toBeCloseTo(0.05)
  })

  it('is unknown without a range', () => {
    expect(amplitude(quote({ high: null }))).toBeNull()
  })
})

describe('limitState', () => {
  it('detects trades at either limit', () => {
    expect(limitState(quote({ price: 110 }))).toBe('limit-up')
    expect(limitState(quote({ price: 90 }))).toBe('limit-down')
    expect(limitState(quote({ price: 109.5 }))).toBeNull()
  })

  it('never flags markets without limits or quotes without trades', () => {
    expect(limitState(quote({ limitUp: null, limitDown: null, price: 500 }))).toBeNull()
    expect(limitState(quote({ price: null }))).toBeNull()
  })
})

describe('basis', () => {
  it('is futures minus spot, positive at a premium', () => {
    expect(basis(quote({ price: 38_997 }), quote({ price: 38_976.81 }))).toBeCloseTo(20.19, 6)
    expect(basis(quote({ price: 38_900 }), quote({ price: 38_976.81 }))).toBeCloseTo(-76.81, 6)
  })

  it('has no value until both have traded', () => {
    expect(basis(quote({ price: null }), quote({ price: 100 }))).toBeNull()
    expect(basis(quote({ price: 100 }), quote({ price: null }))).toBeNull()
  })
})

describe('volumeVsPrevious', () => {
  it("is today's volume over yesterday's", () => {
    expect(volumeVsPrevious(15_000, 30_000)).toBe(0.5)
    expect(volumeVsPrevious(45_000, 30_000)).toBe(1.5)
  })

  it('has no value without a previous volume to compare with', () => {
    expect(volumeVsPrevious(100, null)).toBeNull()
    expect(volumeVsPrevious(100, 0)).toBeNull()
    expect(volumeVsPrevious(null, 100)).toBeNull()
  })
})

describe('bidAskRatio', () => {
  const flow = { bidOrders: 1, askOrders: 1, trades: null, tradedVolume: null }
  it('is bid volume over ask volume', () => {
    expect(bidAskRatio({ ...flow, bidVolume: 24_074_370, askVolume: 11_327_892 })).toBeCloseTo(
      2.1252,
      4,
    )
  })
  it('has no value without asks', () => {
    expect(bidAskRatio({ ...flow, bidVolume: 10, askVolume: 0 })).toBeNull()
  })
})

describe('premiumToNav', () => {
  it('is positive at a premium and negative at a discount', () => {
    expect(premiumToNav(91.3, 91.23)).toBeCloseTo(0.000767, 6)
    expect(premiumToNav(29.3, 29.72)).toBeCloseTo(-0.01413, 5)
  })
  it('has no value without a price', () => {
    expect(premiumToNav(null, 10)).toBeNull()
  })
})
