import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import type { Quote } from '../domain/quote'

import { dailyReference, technicalSnapshot } from './technical'

const TZ = 'Asia/Taipei'
const DAY = 86_400
const START = Date.UTC(2026, 0, 1, 1) / 1000 // 09:00 Taipei

/** One bar per calendar day (weekends don't matter here), close = n for day n (1-based). */
function bars(count: number, shape: (n: number) => Partial<Candle> = () => ({})): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1
    return { time: START + i * DAY, open: n, high: n, low: n, close: n, volume: 1, ...shape(n) }
  })
}

/** A quote traded on day `n` (1-based, same calendar as `bars`). */
function quoteOn(n: number, price: number, extra: Partial<Quote> = {}): Quote {
  return {
    id: 'tse:2330',
    name: '',
    price,
    prevClose: price,
    open: null,
    high: null,
    low: null,
    volume: null,
    limitUp: null,
    limitDown: null,
    bids: [],
    asks: [],
    time: (START + (n - 1) * DAY + 3600) * 1000,
    ...extra,
  }
}

const dateOf = (n: number) => new Date((START + (n - 1) * DAY) * 1000).toISOString().slice(0, 10)

const sum = (from: number, to: number) => ((from + to) * (to - from + 1)) / 2

describe('technicalSnapshot', () => {
  it('averages the 19 prior closes with the live price', () => {
    const ref = dailyReference(bars(25), TZ)
    const snap = technicalSnapshot(ref, quoteOn(26, 26), TZ)
    const ma20 = (sum(7, 25) + 26) / 20
    expect(snap.ma20Gap).toBeCloseTo(26 / ma20 - 1, 10)
    expect(snap.return5d).toBeCloseTo(26 / 21 - 1, 10)
  })

  it("replaces today's partial bar with the live quote", () => {
    const ref = dailyReference(bars(26), TZ) // day 26 is in the series already
    const snap = technicalSnapshot(ref, quoteOn(26, 27), TZ)
    expect(snap.ma20Gap).toBeCloseTo(27 / ((sum(7, 25) + 27) / 20) - 1, 10)
  })

  it('counts the last session once when the market is closed (quote from the last bar day)', () => {
    const ref = dailyReference(bars(25), TZ)
    const snap = technicalSnapshot(ref, quoteOn(25, 25), TZ)
    // Same as a plain 20-day SMA of closes 6..25.
    expect(snap.ma20Gap).toBeCloseTo(25 / (sum(6, 25) / 20) - 1, 10)
    expect(snap.return5d).toBeCloseTo(25 / 20 - 1, 10)
  })

  it('places the price in its 52-week range, including today’s high and low', () => {
    const history = bars(300, (n) => ({ high: n + 10, low: n - 10 }))
    const ref = dailyReference(history, TZ)
    // Window = bars 50..299 (250 before the last) plus bar 300 → range 40..310.
    const snap = technicalSnapshot(ref, quoteOn(301, 175), TZ)
    expect(snap.range52w).toBeCloseTo((175 - 40) / (310 - 40), 10)
    const breakout = technicalSnapshot(ref, quoteOn(301, 320, { high: 330 }), TZ)
    expect(breakout.range52w).toBeCloseTo((320 - 40) / (330 - 40), 10)
  })

  it('reports nothing it cannot back with enough history', () => {
    const short = dailyReference(bars(107), TZ) // e.g. a continuous futures contract
    expect(technicalSnapshot(short, quoteOn(108, 100), TZ).range52w).toBeNull()
    const tiny = dailyReference(bars(10), TZ)
    expect(technicalSnapshot(tiny, quoteOn(11, 10), TZ)).toMatchObject({ ma20Gap: null })
    expect(technicalSnapshot(tiny, quoteOn(11, 10), TZ).return5d).not.toBeNull()
    expect(technicalSnapshot(tiny, quoteOn(11, 10, { time: 0 }), TZ).return5d).toBeNull()
  })

  it('goes by prices adjusted for what went ex since', () => {
    // 100 until it went ex a tenth on day 24, 90 from then on: nothing has moved.
    const level = bars(300, (n) => {
      const close = n < 290 ? 100 : 90
      return { open: close, high: close, low: close, close }
    })
    const ref = dailyReference(level, TZ, [{ date: dateOf(290), factor: 0.9 }])
    const snap = technicalSnapshot(ref, quoteOn(301, 90, { high: 91, low: 89 }), TZ)
    expect(snap.ma20Gap).toBeCloseTo(0, 10)
    expect(snap.range52w).toBeCloseTo(0.5, 10)
    // As traded it would seem to be 9% under its average.
    const raw = technicalSnapshot(dailyReference(level, TZ), quoteOn(301, 90), TZ)
    expect(raw.ma20Gap).toBeLessThan(-0.04)
  })

  it('reads today’s change of the price scale off the limits until it is reported', () => {
    const level = bars(300, () => ({ open: 100, high: 100, low: 100, close: 100 }))
    // Ex 10 today: the reference is 90, its limits 99 and 81.
    const live = quoteOn(301, 90, { prevClose: 100, limitUp: 99, limitDown: 81 })
    const ref = dailyReference(level, TZ, [])
    expect(technicalSnapshot(ref, live, TZ)).toMatchObject({ return5d: 0, ma20Gap: 0 })
    // Today's bar, already there, is on today's scale, and is the quote.
    const today = { ...level[0]!, time: START + 300 * DAY, open: 90, high: 90, low: 90, close: 90 }
    const withToday = dailyReference([...level, today], TZ, [])
    expect(technicalSnapshot(withToday, live, TZ)).toMatchObject({ return5d: 0, ma20Gap: 0 })
    // Reported since, and adjusted for: not twice.
    const reported = dailyReference([...level, today], TZ, [{ date: dateOf(301), factor: 0.9 }])
    expect(technicalSnapshot(reported, live, TZ)).toMatchObject({ return5d: 0, ma20Gap: 0 })
    // Split without limits to tell by how much: nothing is told.
    const split = quoteOn(301, 25, { prevClose: 100 })
    expect(technicalSnapshot(ref, split, TZ).ma20Gap).toBeNull()
  })
})
