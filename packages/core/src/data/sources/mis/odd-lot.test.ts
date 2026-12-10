import { describe, expect, it } from 'vitest'

import afterHours from '../../../../tests/fixtures/mis/stock-info-after-hours-odd.json'
import intraday from '../../../../tests/fixtures/mis/odd-info.json'
import { normalizeAfterHoursOddLots, normalizeOddLots } from './odd-lot'
import { stockInfoResponseSchema } from './stock-info'

describe('normalizeOddLots (getOddInfo, recorded 2026-12-08 16:43 Taipei, after the close)', () => {
  const books = normalizeOddLots(stockInfoResponseSchema.parse(intraday))

  it('reads the intraday odd-lot book in shares, not lots', () => {
    expect(books['tse:2330']).toMatchObject({
      price: 2140,
      prevClose: 2140,
      volume: 1_980_708,
      limitUp: 2350,
      limitDown: 1930,
      time: Date.parse('2026-12-08T13:30:00+08:00'),
    })
    expect(books['tse:2330']!.bids[0]).toEqual({ price: 2135, size: 2024 })
    expect(books['tse:2330']!.asks[0]).toEqual({ price: 2140, size: 1638 })
    expect(books['tse:2330']!.bids).toHaveLength(5)
  })

  it('has no price before the first match, even with a trial price (`pz`)', () => {
    const row = intraday.msgArray[0]!
    const [book] = Object.values(
      normalizeOddLots({
        rtcode: '0000',
        msgArray: [{ ...row, z: '-', trade: undefined, pz: '2100.0000' }],
      }),
    )
    expect(book?.price).toBeNull()
  })

  it('covers ETFs and OTC stocks', () => {
    expect(books['tse:0050']).toMatchObject({ price: 91.5, volume: 7_734_452 })
    expect(books['otc:6488']).toMatchObject({ price: 544, prevClose: 533 })
  })
})

describe('normalizeAfterHoursOddLots (getStockInfo oz/ov/ob/oa/ot, same evening)', () => {
  const evening = Date.parse('2026-12-08T16:43:00+08:00')
  const auctions = normalizeAfterHoursOddLots(stockInfoResponseSchema.parse(afterHours), evening)

  it('reads the 14:30 auction, matching TWSE TWT53U', () => {
    expect(auctions['tse:2330']).toEqual({
      price: 2140,
      prevClose: 2140,
      volume: 42_794,
      bid: 2140,
      ask: 2145,
      time: Date.parse('2026-12-08T14:30:00+08:00'),
    })
    expect(auctions['tse:0050']).toMatchObject({ price: 91.65, volume: 58_913 })
  })

  it("carries the day's reference price (y), not the close (z), as the auction's base", () => {
    // 6488 closed at 541 on a 533 reference; the auction matched at 541, so +8 on the day.
    expect(auctions['otc:6488']).toMatchObject({ price: 541, prevClose: 533 })
  })

  it('reports nothing for a row without an auction time', () => {
    const row = stockInfoResponseSchema.parse(afterHours).msgArray![0]!
    const none = normalizeAfterHoursOddLots(
      { rtcode: '0000', msgArray: [{ ...row, ot: undefined, oz: '-', ov: '-' }] },
      evening,
    )
    expect(none).toEqual({})
  })

  it('keeps an auction with no match as a null price', () => {
    const row = stockInfoResponseSchema.parse(afterHours).msgArray![0]!
    const unmatched = normalizeAfterHoursOddLots(
      { rtcode: '0000', msgArray: [{ ...row, oz: '-', ov: '0' }] },
      evening,
    )
    expect(unmatched['tse:2330']).toMatchObject({ price: null, volume: null, bid: 2140 })
  })

  it("leaves out an auction dated after now: an earlier day's match under today's date", () => {
    const morning = Date.parse('2026-12-08T10:00:00+08:00')
    expect(normalizeAfterHoursOddLots(stockInfoResponseSchema.parse(afterHours), morning)).toEqual(
      {},
    )
  })
})
