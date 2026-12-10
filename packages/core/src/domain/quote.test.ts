import { describe, expect, it } from 'vitest'

import { change, changeRatio, mergeNewer, type Quote } from './quote'

const quote = (overrides: Partial<Quote>): Quote => ({
  id: 'tse:2330',
  name: '台積電',
  price: 100,
  prevClose: 95,
  open: 96,
  high: 101,
  low: 95,
  volume: 1000,
  limitUp: 104.5,
  limitDown: 85.5,
  bids: [],
  asks: [],
  time: 1_000,
  ...overrides,
})

describe('change / changeRatio', () => {
  it('measures the move against the previous close', () => {
    expect(change(quote({}))).toBe(5)
    expect(changeRatio(quote({ price: 104.5 }))).toBeCloseTo(0.1)
  })

  it('is unknown before the first trade', () => {
    expect(change(quote({ price: null }))).toBeNull()
    expect(changeRatio(quote({ price: null }))).toBeNull()
  })
})

describe('mergeNewer', () => {
  it('keeps the previous quote when the incoming one is older', () => {
    const previous = { 'tse:2330': quote({ price: 101, time: 2_000 }) } as const
    const next = { 'tse:2330': quote({ price: 99, time: 1_500 }) }
    expect(mergeNewer(previous, next)['tse:2330']?.price).toBe(101)
  })

  it('takes the incoming quote when it is newer or equal', () => {
    const previous = { 'tse:2330': quote({ price: 101, time: 2_000 }) } as const
    expect(
      mergeNewer(previous, { 'tse:2330': quote({ price: 102, time: 2_000 }) })['tse:2330']?.price,
    ).toBe(102)
    expect(
      mergeNewer(previous, { 'tse:2330': quote({ price: 103, time: 3_000 }) })['tse:2330']?.price,
    ).toBe(103)
  })

  it('takes an incoming quote without a time: the source says there is no trade today yet', () => {
    // Regression (review 2026-12-10): Yahoo answers an untraded stock with no time; yesterday's
    // cached quote must not stand in for today.
    const previous = { 'tse:2330': quote({ price: 101, time: 2_000 }) } as const
    const merged = mergeNewer(previous, { 'tse:2330': quote({ price: null, time: 0 }) })
    expect(merged['tse:2330']).toMatchObject({ price: null, time: 0 })
  })

  it('drops ids that are no longer requested', () => {
    const previous = { 'tse:2330': quote({}), 'otc:6488': quote({ id: 'otc:6488' }) } as const
    const merged = mergeNewer(previous, { 'tse:2330': quote({ time: 5_000 }) })
    expect(Object.keys(merged)).toEqual(['tse:2330'])
  })
})

const pre = (price: number, time: number) => ({ session: '盤前', price, change: 0, time })

describe('mergeNewer with extended prices', () => {
  it('keeps the newer extended price even when the regular part is the same', () => {
    const previous = { 'us:AAPL': quote({ id: 'us:AAPL', time: 1_000, extended: pre(10, 5_000) }) }
    const next = { 'us:AAPL': quote({ id: 'us:AAPL', time: 1_000, extended: pre(9, 4_000) }) }
    expect(mergeNewer(previous, next)['us:AAPL']?.extended?.price).toBe(10)
  })

  it('takes a newer extended price onto a regular part kept from before', () => {
    const previous = { 'us:AAPL': quote({ id: 'us:AAPL', price: 101, time: 2_000 }) }
    const next = {
      'us:AAPL': quote({ id: 'us:AAPL', price: 99, time: 1_000, extended: pre(9, 4_000) }),
    }
    const merged = mergeNewer(previous, next)['us:AAPL']
    expect(merged).toMatchObject({ price: 101, extended: { price: 9 } })
  })

  it('keeps the extended price through a response without one (a failed Nasdaq request)', () => {
    const previous = { 'us:AAPL': quote({ id: 'us:AAPL', time: 1_000, extended: pre(10, 5_000) }) }
    const next = { 'us:AAPL': quote({ id: 'us:AAPL', time: 1_000 }) }
    expect(mergeNewer(previous, next)['us:AAPL']?.extended?.price).toBe(10)
  })

  it('drops it once a regular trade is newer: the next session has begun', () => {
    const previous = { 'us:AAPL': quote({ id: 'us:AAPL', time: 1_000, extended: pre(10, 5_000) }) }
    const next = { 'us:AAPL': quote({ id: 'us:AAPL', time: 6_000 }) }
    expect(mergeNewer(previous, next)['us:AAPL']?.extended).toBeUndefined()
  })
})
