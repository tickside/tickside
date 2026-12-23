import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'

import thinFiveMinute from '../../tests/fixtures/yahoo/chart-5m-1220.json'
import fiveMinute from '../../tests/fixtures/yahoo/chart-5m-2330.json'
import { intradayProfile, volumeRatio } from './intraday-profile'

const TZ = 'Asia/Taipei'
const at = (date: string, time = '00:00') => Date.parse(`${date}T${time}:00+08:00`)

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
