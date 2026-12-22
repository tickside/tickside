import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import type { StockInstitutionalDay, StockMarginDay } from '../domain/chips'
import type { PriceAdjustment } from '../domain/market-day'
import {
  changeReference,
  institutionalChanges,
  isRescaled,
  marginChanges,
  priceChanges,
  type ChangeQuote,
  type StockChange,
} from './stock-changes'

const TZ = 'Asia/Taipei'
const DAY = 86_400_000
/** Consecutive calendar days: the rules count bars, not weekdays. `n` 0 is 2026-01-01. */
const dateOf = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * DAY).toISOString().slice(0, 10)

interface Day {
  close: number
  high?: number
  low?: number
  volume?: number
}
const candles = (days: readonly Day[]): Candle[] =>
  days.map(({ close, high = close, low = close, volume = 100 }, n) => ({
    time: Date.parse(`${dateOf(n)}T09:00:00+08:00`) / 1000,
    open: close,
    high,
    low,
    close,
    volume,
  }))

/** `n` days wobbling by ±1% around 100: an ordinary stock, neither trending nor still. */
const ordinary = (n: number): Day[] =>
  Array.from({ length: n }, (_, i) => ({ close: 100 + (i % 2) }))

/** What the last of `days` shows, as closed. */
const judge = (days: readonly Day[], adjustments: PriceAdjustment[] = []) =>
  priceChanges(changeReference(candles(days), adjustments, TZ)!, null, null, { listed: true })!
    .changes
const onVolume = (volume: number) => judge([...ordinary(100), { close: 100, volume }])
const kinds = (changes: readonly StockChange[]) => changes.map((change) => change.kind)

const quote = (price: number, more: Partial<ChangeQuote> = {}): ChangeQuote => ({
  price,
  prevClose: 100,
  high: price,
  low: price,
  volume: 100,
  limitUp: null,
  limitDown: null,
  ...more,
})

const rescaledWith = (
  prevClose: number,
  limitUp: number | null,
  limitDown: number | null,
  price = prevClose,
) => isRescaled(quote(price, { prevClose, limitUp, limitDown }))

describe('isRescaled', () => {
  // Quotes of 2026-12-22.
  it('sees an ex-dividend in the lower limit', () => {
    expect(rescaledWith(62.4, 68.6, 54.9)).toBe(true) // 1727
    expect(rescaledWith(28, 30.8, 24.05)).toBe(true) // 4562
    expect(rescaledWith(119.5, 131, 106)).toBe(true) // 6924
    // A dividend of a tenth: the limits then look like neither 10% nor 20%.
    expect(rescaledWith(100, 110, 81)).toBe(true)
  })
  it('sees trading resumed after a capital reduction, at a higher reference price', () => {
    expect(rescaledWith(26.75, 37.05, 30.35)).toBe(true) // 6141, reference 33.69
    expect(rescaledWith(6.6, 26.2, 21.5)).toBe(true) // 2380, reference 23.86
  })
  it('does not take rounding, or a leveraged ETF’s wider limits, for one', () => {
    expect(rescaledWith(2195, 2410, 1980)).toBe(false) // 2330
    expect(rescaledWith(23.95, 26.3, 21.6)).toBe(false) // 1101
    expect(rescaledWith(45.92, 50.5, 41.33)).toBe(false) // 0056
    expect(rescaledWith(25.51, 30.61, 20.41)).toBe(false) // 00631L
    expect(rescaledWith(8.22, 9.86, 6.58)).toBe(false) // 00685L
    expect(rescaledWith(1.01, 1.11, 0.91)).toBe(false)
  })
  it('without limits, takes only a move no market makes for one', () => {
    expect(rescaledWith(100, null, null, 19.61)).toBe(true) // a split like 00662's
    expect(rescaledWith(100, null, null, 80)).toBe(false)
  })
})

describe('priceChanges', () => {
  it('says nothing of an ordinary day', () => {
    expect(judge(ordinary(300))).toEqual([])
  })

  it('reports crossing an average only after a stretch on one side of it', () => {
    // Below the 20-day average for long, then above it.
    const falling = Array.from({ length: 80 }, (_, i) => ({ close: 200 - i }))
    expect(judge([...falling, { close: 135 }])).toContainEqual({
      kind: 'ma-cross',
      days: 20,
      side: 'up',
    })
    // The day after, still above: a state, not a change.
    expect(kinds(judge([...falling, { close: 135 }, { close: 136 }]))).not.toContain('ma-cross')
    // Crossing back and forth every day, as the ordinary stock does, is no change either.
    expect(kinds(judge(ordinary(81)))).not.toContain('ma-cross')
  })

  it('reports a new high from the day’s high, once in twenty days, as the rarest span', () => {
    const before = ordinary(270)
    const breakout = { close: 101, high: 101.5 }
    expect(judge([...before, breakout])).toEqual([{ kind: 'extreme', span: '1y', side: 'high' }])
    expect(judge([...before, breakout, { close: 101, high: 102 }])).toEqual([])
    // An older, higher high within the year leaves only the 60-day one.
    const peaked = before.with(150, { close: 101, high: 130 })
    expect(judge([...peaked, breakout])).toEqual([{ kind: 'extreme', span: '60d', side: 'high' }])
    // Equalling the high is not passing it.
    expect(judge([...before, { close: 101 }])).toEqual([])
  })

  it('does not call a year’s high on a security listed for less', () => {
    expect(judge([...ordinary(100), { close: 101, high: 101.5 }])).toEqual([
      { kind: 'extreme', span: '60d', side: 'high' },
    ])
  })

  it('measures a move against the security’s own usual one', () => {
    // ±1% a day: 2% is not out of the ordinary, 4% is.
    expect(kinds(judge([...ordinary(100), { close: 103 }]))).not.toContain('move')
    const [move] = judge([...ordinary(100), { close: 105 }]).filter((c) => c.kind === 'move')
    expect(move).toMatchObject({ kind: 'move', ratio: expect.closeTo(105 / 101 - 1, 6) })
    // The same 4% on a stock that moves 5% a day is nothing.
    const wild = Array.from({ length: 101 }, (_, i) => ({ close: i % 2 ? 105 : 100 }))
    expect(kinds(judge([...wild, { close: 104 }]))).not.toContain('move')
  })

  it('reports volume from 2.5 times the average of the twenty days before', () => {
    expect(onVolume(249)).toEqual([])
    expect(onVolume(250)).toEqual([{ kind: 'volume', times: 2.5 }])
  })

  it('does not read an ex-dividend as a fall', () => {
    // 100–101 for long, then ex a dividend of 8 and trading on as before, 8 lower.
    const days = [...ordinary(300), { close: 93 }]
    const event = { code: '1', date: dateOf(300), before: 101, reference: 93 }
    expect(kinds(judge(days))).toEqual(['extreme', 'move'])
    expect(judge(days, [event])).toEqual([])
    // Nor in the days after it, when the average still holds the old prices.
    const later = [...days, ...Array.from({ length: 15 }, (_, i) => ({ close: 93 - (i % 2) }))]
    expect(judge(later, [event])).toEqual([])
  })

  it('leaves volume out while a split changes how many shares there are', () => {
    const split = [...ordinary(100), { close: 25, volume: 400 }]
    const event = { code: '1', date: dateOf(100), before: 101, reference: 25.25 }
    expect(judge(split, [event])).toEqual([])
    expect(judge([...split, { close: 25.25, volume: 400 }], [event])).toEqual([])
  })

  describe('with a live quote', () => {
    const reference = changeReference(candles(ordinary(270)), [], TZ)!
    const live = (q: ChangeQuote, day: string, listed = true) =>
      priceChanges(reference, q, day, { listed })

    it('judges the quote’s day against every bar before it', () => {
      expect(live(quote(101, { high: 101.5 }), dateOf(270))).toEqual({
        date: dateOf(270),
        changes: [{ kind: 'extreme', span: '1y', side: 'high' }],
      })
      // The history ends with today's own bar: that bar is replaced, not counted as the past.
      const withToday = changeReference(
        candles([...ordinary(270), { close: 101, high: 101.2, volume: 100 }]),
        [],
        TZ,
      )!
      expect(
        priceChanges(withToday, quote(101, { high: 101.5 }), dateOf(270), { listed: true })!
          .changes,
      ).toEqual([{ kind: 'extreme', span: '1y', side: 'high' }])
    })

    it('keeps the bar’s extremes the quote’s session does not have', () => {
      // A future's day-session quote (high 101) after a night that reached 102.
      const night = changeReference(
        candles([...ordinary(270), { close: 101, high: 102, low: 100 }]),
        [],
        TZ,
      )!
      expect(priceChanges(night, quote(101), dateOf(270), { listed: false })!.changes).toEqual([
        { kind: 'extreme', span: '1y', side: 'high' },
      ])
    })

    it('has no answer for a quote older than the history', () => {
      expect(live(quote(100), dateOf(200))).toBeNull()
    })

    it('compares volume only when the two are in one unit', () => {
      const busy = quote(100, { volume: 1000 })
      expect(kinds(live(busy, dateOf(270))!.changes)).toEqual(['volume'])
      expect(live(busy, dateOf(270), false)!.changes).toEqual([])
    })

    it('has no answer on an ex-dividend day until the reference price is known', () => {
      // 6924 on 2026-12-22: last close 119.5, reference 117.33, limit down 106 (of 117.33).
      const ex = quote(113, { prevClose: 119.5, limitUp: 131, limitDown: 106 })
      expect(live(ex, dateOf(270))).toBeNull()
      const event = { code: '1', date: dateOf(270), before: 119.5, reference: 117.33 }
      const known = changeReference(candles(ordinary(270)), [event], TZ)!
      expect(priceChanges(known, ex, dateOf(270), { listed: true })).not.toBeNull()
    })
  })
})

const flow = (net: number) => ({ buy: 0, sell: 0, net })
const institutional = (foreign: readonly number[], trust: readonly number[] = []) =>
  foreign.map((net, n): StockInstitutionalDay => ({
    date: dateOf(n),
    foreign: flow(net),
    trust: flow(trust[n] ?? 0),
    dealer: flow(0),
    total: flow(net),
    foreignHolding: null,
  }))

const runs = (...nets: number[]) => institutionalChanges(institutional(nets))!.runs
const foreignChanges = (nets: number[]) => institutionalChanges(institutional(nets))!.changes

describe('institutionalChanges', () => {
  it('reports a turn after five days one way, with their number', () => {
    expect(foreignChanges([-9, 5, 6, 4, 7, 5, -6])).toEqual([
      { kind: 'flow-turn', group: 'foreign', side: 'sell', after: 5 },
    ])
    expect(foreignChanges([-9, -2, 6, 4, 7, 5, -6])).toEqual([])
    // A day the other way that is small for this stock does not end the run.
    expect(foreignChanges([-9, 500, 600, 400, 700, 500, -6])).toEqual([])
    // A day without a net position is no turn.
    expect(foreignChanges([5, 6, 4, 7, 5, 0])).toEqual([])
  })

  it('reports the largest day only with sixty days to compare', () => {
    const quiet = Array.from({ length: 59 }, (_, i) => (i % 2 ? 10 : -10))
    expect(institutionalChanges(institutional([...quiet, -11]))).toEqual({
      date: dateOf(59),
      changes: [{ kind: 'flow-record', group: 'foreign', side: 'sell', lots: 11 }],
    })
    expect(institutionalChanges(institutional([...quiet, 10]))!.changes).toEqual([])
    expect(institutionalChanges(institutional([...quiet.slice(1), -11]))!.changes).toEqual([])
  })

  it('tells the two groups apart', () => {
    const none = Array.from({ length: 7 }, () => 0)
    expect(institutionalChanges(institutional(none, [-9, -5, -6, -4, -7, -5, 6]))!.changes).toEqual(
      [{ kind: 'flow-turn', group: 'trust', side: 'buy', after: 6 }],
    )
  })

  it('gives a run from its eighth day on, apart from the changes', () => {
    const week = [-9, 5, 6, 4, 7, 5, 6, 4]
    expect(runs(...week)).toBeUndefined()
    expect(runs(...week, 3)).toEqual([
      { group: 'foreign', side: 'buy', days: 8, lots: 40, whole: false },
    ])
    // It has ended, whatever the size of the day that ended it.
    expect(runs(...week, 3, -1)).toBeUndefined()
    expect(runs(...week, 3, 0)).toBeUndefined()
    // Longer than the sixty days the changes look at, and maybe longer still.
    expect(runs(...Array.from({ length: 65 }, () => -2))).toEqual([
      { group: 'foreign', side: 'sell', days: 65, lots: 130, whole: true },
    ])
    expect(foreignChanges([...week, 3])).toEqual([])
  })

  it('has no answer without data', () => {
    expect(institutionalChanges([])).toBeNull()
  })
})

const margin = (balances: readonly number[]) =>
  balances.map((balance, n): StockMarginDay => ({
    date: dateOf(n),
    margin: { buy: 0, sell: 0, repay: 0, balance, limit: 0 },
    short: { buy: 0, sell: 0, repay: 0, balance: 0, limit: 0 },
    offset: 0,
    lending: { sell: 0, repay: 0, balance: 0 },
  }))

describe('marginChanges', () => {
  /** Up and down by 10: a five-day change of 10 at most. */
  const steady = Array.from({ length: 64 }, (_, i) => 1000 + (i % 2) * 10)

  it('reports the largest five-day change on the day it becomes the largest', () => {
    const jump = [...steady, 900]
    expect(marginChanges(margin(jump))).toEqual({
      date: dateOf(64),
      changes: [{ kind: 'margin-record', side: 'down', lots: 110 }],
    })
    expect(marginChanges(margin([...jump, 800]))!.changes).toEqual([])
    expect(marginChanges(margin([...steady, 1000]))!.changes).toEqual([])
  })

  it('does not call it the largest with less history', () => {
    expect(marginChanges(margin([...steady.slice(1), 900]))!.changes).toEqual([])
  })
})
