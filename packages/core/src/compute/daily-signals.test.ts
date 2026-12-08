import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'

import thinFiveMinute from '../../tests/fixtures/yahoo/chart-5m-1220.json'
import fiveMinute from '../../tests/fixtures/yahoo/chart-5m-2330.json'
import {
  breaksPreviousRange,
  dailyBars,
  intradayProfile,
  isNewHigh,
  isNewLow,
  kdCross,
  maGap,
  rsiNow,
  streak,
  touchesBand,
  volumeRatio,
  withLiveBar,
  type LiveSeries,
} from './daily-signals'

const TZ = 'Asia/Taipei'
const at = (date: string, time = '00:00') => Date.parse(`${date}T${time}:00+08:00`)

/** Weekday dates ending on 2026-12-07 (a Monday), oldest first. */
function weekdays(count: number): string[] {
  const dates: string[] = []
  for (let t = at('2026-12-07'); dates.length < count; t -= 86_400_000) {
    const day = new Date(t + 8 * 3_600_000).getUTCDay()
    if (day !== 0 && day !== 6)
      dates.unshift(new Date(t + 8 * 3_600_000).toISOString().slice(0, 10))
  }
  return dates
}

const candle = (date: string, close: number, high = close, low = close): Candle => ({
  time: at(date) / 1000,
  open: close,
  high,
  low,
  close,
  volume: 1,
})

/** Prior closes plus today's price, ranges equal to the close unless given. */
const series = (closes: number[], highs = closes, lows = closes): LiveSeries => ({
  close: closes,
  high: highs,
  low: lows,
})

const quote = (price: number, high = price, low = price) => ({ price, high, low })
const TODAY = '2026-12-08'
/** Taiwan's session, 09:00–13:30, in minutes. */
const TW_SESSION = { open: 9 * 60, close: 13 * 60 + 30 }

/** A recorded Yahoo chart response as bars (compute/ tests do not import data/). */
function barsOf(response: typeof fiveMinute): Candle[] {
  const { timestamp, indicators } = response[0]!.chart
  const q = indicators.quote[0]!
  return timestamp.map((time, i) => ({
    time,
    open: q.open[i]!,
    high: q.high[i]!,
    low: q.low[i]!,
    close: q.close[i]!,
    volume: q.volume[i]!,
  }))
}

const flat = (n: number) => Array.from({ length: n }, () => 10)
/** Yesterday 9–12, closing at 10; today at `price`. */
const afterRange = (price: number) => series([10, price], [12, price], [9, price])

describe('withLiveBar', () => {
  it('counts today once, as the quote, whether or not the daily series has it already', () => {
    const dates = weekdays(3)
    const prior = dailyBars(
      dates.map((d, i) => candle(d, 10 + i)),
      TZ,
    )
    const withToday = dailyBars(
      [...dates.map((d, i) => candle(d, 10 + i)), candle('2026-12-08', 99)],
      TZ,
    )
    const expected = { close: [10, 11, 12, 13], high: [10, 11, 12, 14], low: [10, 11, 12, 13] }
    expect(withLiveBar(prior, quote(13, 14), TODAY)).toEqual(expected)
    expect(withLiveBar(withToday, quote(13, 14), TODAY)).toEqual(expected)
  })

  it('has nothing before the first trade', () => {
    expect(withLiveBar(dailyBars([], TZ), { price: null, high: null, low: null }, TODAY)).toBe(null)
  })

  it('keeps the most recent 260 bars', () => {
    const bars = dailyBars(
      weekdays(300).map((d) => candle(d, 1)),
      TZ,
    )
    expect(bars.close).toHaveLength(260)
    expect(bars.date.at(-1)).toBe('2026-12-07')
  })
})

describe('daily signals with today as the last bar', () => {
  it('measures the price against an average that includes today', () => {
    // (10 × 4 + 12) / 5 = 10.4
    expect(maGap(series([10, 10, 10, 10, 12]), 5)).toBeCloseTo(12 / 10.4 - 1)
    expect(maGap(series([10, 10, 12]), 5)).toBeNull()
  })

  it('calls a new high only above every earlier high in the window', () => {
    const highs = [15, 11, 12, 13]
    expect(isNewHigh(series([1, 1, 1, 1, 1], [...highs, 16]), 5)).toBe(true)
    expect(isNewHigh(series([1, 1, 1, 1, 1], [...highs, 15]), 5)).toBe(false)
    // The 15 falls out of a 4-day window.
    expect(isNewHigh(series([1, 1, 1, 1, 1], [...highs, 14]), 4)).toBe(true)
    expect(isNewHigh(series([1, 1], [1, 2]), 5)).toBeNull()
    expect(isNewLow(series([1, 1, 1], [1, 1, 1], [5, 4, 3]), 3)).toBe(true)
  })

  it('needs about a year of bars for a 52-week high, not exactly 249', () => {
    expect(isNewHigh(series(flat(241), [...flat(240), 11]), 250)).toBe(true)
    expect(isNewHigh(series(flat(200), [...flat(199), 11]), 250)).toBeNull()
  })

  it('compares the price with yesterday’s range', () => {
    expect(breaksPreviousRange(afterRange(12.5), 'up')).toBe(true)
    expect(breaksPreviousRange(afterRange(12), 'up')).toBe(false)
    expect(breaksPreviousRange(afterRange(8.9), 'down')).toBe(true)
  })

  it('counts consecutive up or down days, today included', () => {
    expect(streak(series([9, 10, 11, 12, 13]), 'up')).toBe(4)
    expect(streak(series([9, 10, 11, 12, 12]), 'up')).toBe(0)
    expect(streak(series([12, 10, 11, 10, 9]), 'down')).toBe(2)
  })

  it('sees a KD golden cross on the day K moves above D, not the day after', () => {
    // A slide keeps K below D; a jump to the top of the range lifts K above D.
    const slide = [...flat(20), 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9]
    const cross = series([...slide, 19])
    expect(kdCross(cross, 'golden')).toBe(true)
    expect(kdCross(cross, 'dead')).toBe(false)
    expect(kdCross(series([...slide, 19, 20]), 'golden')).toBe(false)
    expect(kdCross(series([20, 19]), 'golden')).toBeNull()
  })

  it('calls no cross before KD has settled from its start at 50', () => {
    // A young series: K and D still near 50, so a cross says nothing yet.
    expect(
      kdCross(series([20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 19]), 'golden'),
    ).toBeNull()
  })

  it('reads RSI at the extremes', () => {
    expect(rsiNow(series([1, 2, 3, 4, 5, 6, 7, 8]), 6)).toBe(100)
    expect(rsiNow(series([8, 7, 6, 5, 4, 3, 2, 1]), 6)).toBe(0)
    expect(rsiNow(series([1, 2, 3]), 6)).toBeNull()
  })

  it('touches a band only well outside the recent swings', () => {
    // Alternating 9 and 11: mean about 10, σ about 1, so the bands sit near 8 and 12.
    const swings = Array.from({ length: 19 }, (_, i) => (i % 2 === 0 ? 9 : 11))
    expect(touchesBand(series([...swings, 10.5]), 'upper')).toBe(false)
    expect(touchesBand(series([...swings, 14]), 'upper')).toBe(true)
    expect(touchesBand(series([...swings, 6]), 'lower')).toBe(true)
    expect(touchesBand(series([...swings, 9]), 'lower')).toBe(false)
    expect(touchesBand(series(swings.slice(0, 10)), 'upper')).toBeNull()
  })
})

describe('intradayProfile and volumeRatio (2330 5-minute bars, recorded 2026-12-08 11:30)', () => {
  const bars = barsOf(fiveMinute)
  const profile = intradayProfile(bars, TZ, TODAY, TW_SESSION)!

  /** Each day's total, worked out here without the profile's code. */
  const totals = new Map<string, number>()
  for (const bar of bars) {
    const date = new Date(bar.time * 1000 + 8 * 3_600_000).toISOString().slice(0, 10)
    totals.set(date, (totals.get(date) ?? 0) + bar.volume)
  }
  const lastFive = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']

  it('averages the five complete days before today, mark by mark, 09:05 to 13:30', () => {
    expect(profile.days).toBe(5)
    expect(profile.marks).toHaveLength(54)
    expect(profile.marks[0]).toBe(9 * 60 + 5)
    expect(profile.marks.at(-1)).toBe(13 * 60 + 30)
    const average = lastFive.reduce((sum, d) => sum + totals.get(d)!, 0) / 5
    expect(profile.cumulative.at(-1)).toBeCloseTo(average)
    // Cumulative volume never falls.
    for (let i = 1; i < 54; i++) {
      expect(profile.cumulative[i]).toBeGreaterThanOrEqual(profile.cumulative[i - 1]!)
    }
  })

  it('compares today with the average by the same time, between marks too', () => {
    const [first, second] = [profile.cumulative[0]!, profile.cumulative[1]!]
    expect(volumeRatio(profile, first * 2, at('2026-12-08', '09:05'), TZ)).toBeCloseTo(2)
    // 09:07 is two of the five minutes from 09:05 to 09:10.
    const expected = first + (second - first) * 0.4
    expect(volumeRatio(profile, expected, at('2026-12-08', '09:07'), TZ)).toBeCloseTo(1)
    // Into the closing auction (13:25–13:30) the 13:25 average stands, not a climb to 13:30.
    expect(volumeRatio(profile, profile.cumulative.at(-2)!, at(TODAY, '13:28'), TZ)).toBeCloseTo(1)
    // After the last mark the day's total is the reference.
    expect(
      volumeRatio(profile, profile.cumulative.at(-1)!, at('2026-12-08', '14:00'), TZ),
    ).toBeCloseTo(1)
  })

  it('says nothing in the first minutes of the session', () => {
    expect(volumeRatio(profile, 1000, at('2026-12-08', '09:03'), TZ)).toBeNull()
  })
})

describe('intradayProfile for a thinly traded stock (1220, recorded 2026-12-08 12:00)', () => {
  // Yahoo leaves out 5-minute bars without trades: 9 to 30 bars a day here, not 54.
  const bars = barsOf(thinFiveMinute)
  const profile = intradayProfile(bars, TZ, TODAY, TW_SESSION)!

  it('still averages the last five trading days, on the full grid of marks', () => {
    expect(profile.days).toBe(5)
    expect(profile.marks).toHaveLength(54)
    expect(profile.marks[0]).toBe(9 * 60 + 5)
    const lastFive = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']
    const total = bars
      .filter((bar) =>
        lastFive.includes(new Date(bar.time * 1000 + 8 * 3_600_000).toISOString().slice(0, 10)),
      )
      .reduce((sum, bar) => sum + bar.volume, 0)
    expect(profile.cumulative.at(-1)).toBeCloseTo(total / 5)
  })

  it('leaves out days more than two weeks old', () => {
    // Two weeks after 12/8, the last recorded day, only that day is recent enough.
    expect(intradayProfile(bars, TZ, '2026-12-22', TW_SESSION)?.days).toBe(1)
    expect(intradayProfile(bars, TZ, '2027-01-08', TW_SESSION)).toBeNull()
  })
})
