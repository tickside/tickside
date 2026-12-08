import { describe, expect, it } from 'vitest'

import type { Quote } from '@tickside/core/domain/quote'

import { extendedView } from './extended-hours'

// Friday 2026-12-04: NVDA closed at 180.00 (16:00 New York = 21:00Z), up 5 from 175.
const close = Date.UTC(2026, 11, 4, 21, 0)
const quote = (extended?: Quote['extended']): Quote => ({
  id: 'us:NVDA',
  name: '輝達',
  price: 180,
  prevClose: 175,
  open: 176,
  high: 181,
  low: 175.5,
  volume: 1,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: close,
  ...(extended ? { extended } : {}),
})
// Friday's post-market at 19:59 New York: 00:59Z, Saturday 08:59 in Taipei.
const postMarket = {
  session: '盤後',
  price: 181.8,
  change: 1.8,
  time: Date.UTC(2026, 11, 5, 0, 59),
}

describe('extendedView', () => {
  it('measures the move from the regular close on screen, not the previous close', () => {
    const view = extendedView('us:NVDA', quote(postMarket), new Date(Date.UTC(2026, 11, 5, 7)))
    // 1.8 / 180; against the previous close (175) it would read +1.03%.
    expect(view).toMatchObject({ session: '盤後', price: '181.80', percent: '+1.00%' })
    expect(view?.tone).toBe('text-up')
  })

  it('stamps Taipei time, with the date once that day is over', () => {
    const sameDay = extendedView('us:NVDA', quote(postMarket), new Date(Date.UTC(2026, 11, 5, 7)))
    expect(sameDay?.stamp).toBe('08:59')
    // Sunday 00:30 in Taipei is still Saturday in UTC: the Taipei date decides.
    const nextDay = extendedView(
      'us:NVDA',
      quote(postMarket),
      new Date(Date.UTC(2026, 11, 5, 16, 30)),
    )
    expect(nextDay?.stamp).toBe('12/5 08:59')
  })

  it('names the close by its New York trading day and keeps the points for the hover', () => {
    const view = extendedView('us:NVDA', quote(postMarket), new Date(Date.UTC(2026, 11, 5, 7)))
    // The close at 21:00Z on 12/4 is Saturday 05:00 in Taipei; it is Friday's close.
    expect(view?.hint).toContain('較 12/4 收盤 +1.80（+1.00%）')
    expect(view?.hint).toContain('12/5 08:59 成交（台北時間）')
  })

  it('colours a drop down and gives nothing without an extended trade', () => {
    const drop = {
      session: '盤前',
      price: 178.2,
      change: -1.8,
      time: Date.UTC(2026, 11, 7, 10, 58),
    }
    const view = extendedView('us:NVDA', quote(drop), new Date(Date.UTC(2026, 11, 7, 11)))
    expect(view).toMatchObject({ percent: '−1.00%', tone: 'text-down', stamp: '18:58' })
    expect(extendedView('us:NVDA', quote(), new Date())).toBeNull()
  })
})
