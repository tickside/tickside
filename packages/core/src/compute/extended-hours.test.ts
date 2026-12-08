import { describe, expect, it } from 'vitest'

import { extendedQuoteOf, followsRegularClose } from './extended-hours'

const follows = (quoteTime: string, tradeTime: string) =>
  followsRegularClose({ time: Date.parse(quoteTime) }, Date.parse(tradeTime))

describe('followsRegularClose', () => {
  it('pairs post-market with the same day, pre-market and overnight with the trading day before', () => {
    const mondayClose = '2026-12-07T16:00:01-05:00'
    expect(follows(mondayClose, '2026-12-07T17:30:00-05:00')).toBe(true)
    expect(follows(mondayClose, '2026-12-07T22:00:00-05:00')).toBe(true)
    expect(follows(mondayClose, '2026-12-08T02:00:00-05:00')).toBe(true)
    expect(follows(mondayClose, '2026-12-08T05:30:00-05:00')).toBe(true)
    expect(follows('2026-12-04T16:00:01-05:00', '2026-12-08T05:30:00-05:00')).toBe(false)
  })

  it('reaches back over weekends and holidays', () => {
    const friday = '2026-12-04T16:00:01-05:00'
    expect(follows(friday, '2026-12-06T21:30:00-05:00')).toBe(true) // Sunday overnight
    expect(follows(friday, '2026-12-07T05:00:00-05:00')).toBe(true) // Monday pre-market
    // Thanksgiving (Thursday 2026-11-26) evening's overnight follows Wednesday's close.
    expect(follows('2026-11-25T16:00:01-05:00', '2026-11-26T22:00:00-05:00')).toBe(true)
  })

  it('waits for Yahoo’s delayed quote to reach the close, but takes an early close', () => {
    // 16:05 post-market trade while Yahoo's 15-minute-delayed quote is still at 15:50.
    expect(follows('2026-12-07T15:50:00-05:00', '2026-12-07T16:05:00-05:00')).toBe(false)
    // Black Friday closes at 13:00; Monday's pre-market follows it.
    expect(follows('2026-11-27T13:00:01-05:00', '2026-11-30T05:00:00-05:00')).toBe(true)
  })
})

describe('extendedQuoteOf', () => {
  const close = { price: 349.46, time: Date.parse('2026-12-07T16:00:01-05:00') } as const
  const trade = { session: '盤前', price: 348.5298, time: Date.parse('2026-12-08T05:21:00-05:00') }

  it('sets the trade against the quote’s own close', () => {
    expect(extendedQuoteOf(close, trade)).toEqual({ ...trade, change: expect.closeTo(-0.9302, 8) })
  })

  it('gives nothing without a trade, a price, or the close the trade follows', () => {
    expect(extendedQuoteOf(close, undefined)).toBeNull()
    expect(extendedQuoteOf({ ...close, price: null }, trade)).toBeNull()
    const older = { ...close, time: Date.parse('2026-12-04T16:00:01-05:00') }
    expect(extendedQuoteOf(older, trade)).toBeNull()
  })
})
