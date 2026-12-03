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

  it('drops ids that are no longer requested', () => {
    const previous = { 'tse:2330': quote({}), 'otc:6488': quote({ id: 'otc:6488' }) } as const
    const merged = mergeNewer(previous, { 'tse:2330': quote({ time: 5_000 }) })
    expect(Object.keys(merged)).toEqual(['tse:2330'])
  })
})
