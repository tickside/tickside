import { describe, expect, it } from 'vitest'

import type { Quote } from '../domain/quote'

import { amplitude, limitState } from './quote-metrics'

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
