import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import type { Quote } from '../domain/quote'

import { dailyReference, technicalSnapshot, week52Range } from './technical'

const TZ = 'Asia/Taipei'
const DAY = 86_400

/** `count` daily bars ending on 2026-12-07 (Taipei 09:00), oldest first. */
function bars(
  count: number,
  highOf: (i: number) => number,
  lowOf: (i: number) => number,
): Candle[] {
  const last = Date.parse('2026-12-07T01:00:00Z') / 1000
  return Array.from({ length: count }, (_, i) => ({
    time: last - (count - 1 - i) * DAY,
    open: 100,
    high: highOf(i),
    low: lowOf(i),
    close: 100,
    volume: 1,
  }))
}

const quote = (price: number, high: number, low: number, at: string): Quote => ({
  id: 'tse:2330',
  name: '台積電',
  price,
  prevClose: 100,
  open: price,
  high,
  low,
  volume: 1,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time: Date.parse(at),
})

describe('week52Range', () => {
  it('spans the year of history and today’s live range', () => {
    // The year peaks at 180 (bar 100) and bottoms at 60 (bar 200); today trades 90–120.
    const reference = dailyReference(
      bars(
        260,
        (i) => (i === 100 ? 180 : 110),
        (i) => (i === 200 ? 60 : 95),
      ),
      TZ,
    )
    const today = quote(115, 120, 90, '2026-12-08T03:00:00Z')
    expect(week52Range(reference, today, TZ)).toEqual({ high: 180, low: 60 })
    // A new high today counts.
    expect(week52Range(reference, quote(190, 195, 150, '2026-12-08T03:00:00Z'), TZ)).toEqual({
      high: 195,
      low: 60,
    })
  })

  it('agrees with the 52週 position the watchlist shows', () => {
    const reference = dailyReference(
      bars(
        260,
        (i) => 100 + (i % 37),
        (i) => 80 - (i % 23),
      ),
      TZ,
    )
    const today = quote(110, 112, 104, '2026-12-08T03:00:00Z')
    const range = week52Range(reference, today, TZ)!
    const { range52w } = technicalSnapshot(reference, today, TZ)
    expect((110 - range.low) / (range.high - range.low)).toBeCloseTo(range52w!)
  })

  it('counts today’s bar once, as the live quote, when the history already has it', () => {
    // History ends on the quote's own day with a stale 300 high: the quote supersedes it.
    const reference = dailyReference(
      bars(
        260,
        (i) => (i === 259 ? 300 : 110),
        () => 95,
      ),
      TZ,
    )
    const sameDay = quote(105, 108, 100, '2026-12-07T03:00:00Z')
    expect(week52Range(reference, sameDay, TZ)).toEqual({ high: 110, low: 95 })
  })

  it('gives nothing for less than about a year of history', () => {
    const reference = dailyReference(
      bars(
        120,
        () => 110,
        () => 95,
      ),
      TZ,
    )
    expect(week52Range(reference, quote(100, 101, 99, '2026-12-08T03:00:00Z'), TZ)).toBeNull()
  })
})
