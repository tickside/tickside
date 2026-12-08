import { describe, expect, it } from 'vitest'

import type { OddLotAfterHours } from '@tickside/core/domain/odd-lot'
import { auctionPlan } from '@/queries/odd-lot'

import { auctionNote, stampLabel } from './stamps'

const taipei = (iso: string) => new Date(`${iso}+08:00`)
const auctionOn = (date: string): OddLotAfterHours => ({
  price: 2140,
  prevClose: 2130,
  volume: 42_794,
  bid: 2140,
  ask: 2145,
  time: taipei(`${date}T14:30:00`).getTime(),
})

describe('stampLabel', () => {
  it('writes only the time for today, and the date for an earlier day', () => {
    const now = taipei('2026-12-09T08:40:00')
    expect(stampLabel(taipei('2026-12-09T08:35:10').getTime(), now)).toBe('08:35')
    expect(stampLabel(taipei('2026-12-08T13:30:45').getTime(), now)).toBe('12/8 13:30')
  })

  it('uses the Taipei date, not the browser’s', () => {
    // 12/8 15:00 UTC is 23:00 in Taipei, and 17:00 UTC is already 12/9 01:00 there: a
    // different day in Taipei, the same one in UTC.
    const now = new Date('2026-12-08T17:00:00Z')
    expect(stampLabel(new Date('2026-12-08T15:00:00Z').getTime(), now)).toBe('12/8 23:00')
    // And the other way: 12/8 23:30 UTC and 12/9 00:30 UTC are both 12/9 in Taipei.
    const later = new Date('2026-12-09T00:30:00Z')
    expect(stampLabel(new Date('2026-12-08T23:30:00Z').getTime(), later)).toBe('07:30')
  })

  it('has nothing to say without a time', () => {
    expect(stampLabel(0, new Date())).toBeNull()
  })
})

describe('auctionNote', () => {
  it('dates today’s auction', () => {
    const plan = auctionPlan(taipei('2026-12-08T15:00:00'))
    expect(auctionNote(plan, auctionOn('2026-12-08'))).toEqual({
      label: '12/8 14:30 撮合',
      pending: null,
    })
  })

  it('says when today’s comes while showing yesterday’s', () => {
    const plan = auctionPlan(taipei('2026-12-09T10:00:00'))
    expect(auctionNote(plan, auctionOn('2026-12-08'))).toEqual({
      label: '12/8 14:30 撮合',
      pending: '今日 14:30 後更新',
    })
  })

  it('says the result is on its way after 14:30, and stops saying so at 15:30', () => {
    expect(
      auctionNote(auctionPlan(taipei('2026-12-09T14:40:00')), auctionOn('2026-12-08')),
    ).toEqual({ label: '12/8 14:30 撮合', pending: '今日結果尚未公布，每分鐘重查' })
    expect(
      auctionNote(auctionPlan(taipei('2026-12-09T16:00:00')), auctionOn('2026-12-08')),
    ).toEqual({ label: '12/8 14:30 撮合', pending: null })
  })

  it('promises nothing on a day without trading', () => {
    // 2026-12-12 is a Saturday.
    const plan = auctionPlan(taipei('2026-12-12T10:00:00'))
    expect(auctionNote(plan, auctionOn('2026-12-11'))).toEqual({
      label: '12/11 14:30 撮合',
      pending: null,
    })
  })
})
