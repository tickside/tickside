import { describe, expect, it } from 'vitest'

import type { OddLotAfterHours } from '@tickside/core/domain/odd-lot'

import { auctionPlan, awaitingAuction, isTodaysAuction } from './odd-lot'

/** A Taipei wall-clock time (UTC+8, no daylight saving). */
const taipei = (iso: string) => new Date(`${iso}+08:00`)
const auctionOn = (date: string): OddLotAfterHours => ({
  price: 2140,
  prevClose: 2130,
  volume: 42_794,
  bid: 2140,
  ask: 2145,
  time: taipei(`${date}T14:30:00`).getTime(),
})

describe('auctionPlan', () => {
  it('moves to a new slot right after the 14:30 auction on a trading day', () => {
    // 2026-12-08 is a Tuesday.
    const before = auctionPlan(taipei('2026-12-08T14:30:30'))
    const after = auctionPlan(taipei('2026-12-08T14:31:00'))
    expect(before).toMatchObject({ today: '2026-12-08', tradingDay: true, due: false })
    expect(after).toMatchObject({ today: '2026-12-08', due: true, waiting: true })
    expect(after.slot).not.toBe(before.slot)
  })

  it('stops waiting for the result at 15:30', () => {
    expect(auctionPlan(taipei('2026-12-08T15:29:00')).waiting).toBe(true)
    expect(auctionPlan(taipei('2026-12-08T15:30:00'))).toMatchObject({ due: true, waiting: false })
  })

  it('never expects an auction on a weekend or holiday', () => {
    // 2026-12-12 is a Saturday; 2026-12-09 is marked a holiday here.
    expect(auctionPlan(taipei('2026-12-12T16:00:00'))).toMatchObject({
      tradingDay: false,
      due: false,
      waiting: false,
    })
    expect(auctionPlan(taipei('2026-12-09T16:00:00'), new Set(['2026-12-09']))).toMatchObject({
      tradingDay: false,
      due: false,
    })
  })

  it('keeps one slot from midnight to the auction, and a new one the next day', () => {
    const morning = auctionPlan(taipei('2026-12-08T09:00:00')).slot
    expect(auctionPlan(taipei('2026-12-08T13:59:00')).slot).toBe(morning)
    expect(auctionPlan(taipei('2026-12-09T09:00:00')).slot).not.toBe(morning)
  })
})

describe('awaitingAuction', () => {
  const due = auctionPlan(taipei('2026-12-08T14:35:00'))

  it('asks again while the source still shows the previous day after 14:30', () => {
    expect(isTodaysAuction(due, auctionOn('2026-12-07'))).toBe(false)
    expect(awaitingAuction(due, auctionOn('2026-12-07'))).toBe(true)
    expect(awaitingAuction(due, null)).toBe(true)
  })

  it('stops once today’s result is in', () => {
    expect(isTodaysAuction(due, auctionOn('2026-12-08'))).toBe(true)
    expect(awaitingAuction(due, auctionOn('2026-12-08'))).toBe(false)
  })

  it('does not ask before the auction or after the wait', () => {
    expect(awaitingAuction(auctionPlan(taipei('2026-12-08T11:00:00')), null)).toBe(false)
    expect(awaitingAuction(auctionPlan(taipei('2026-12-08T16:00:00')), null)).toBe(false)
  })
})
