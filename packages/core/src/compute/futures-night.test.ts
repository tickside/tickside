import { describe, expect, it } from 'vitest'

import type { Candle } from '../domain/candle'
import { zonedClock } from '../domain/market'

import fixture from '../../tests/fixtures/yahoo/chart-1m-fut-friday-night.json'
import { realignFuturesNights, realignNightBars } from './futures-night'

const taipei = (bar: Candle) => {
  const { date, minutes } = zonedClock(new Date(bar.time * 1000), 'Asia/Taipei')
  return `${date} ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
const at = (iso: string): Candle => ({
  time: Date.parse(iso) / 1000,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
  volume: 1,
})

describe('realignNightBars (WTX& 1m, recorded Friday 2026-12-04 16:08 Taipei, night session)', () => {
  // Timestamps straight from the recorded response (compute/ does not import data/).
  const bars = fixture[0]!.chart.timestamp.map((time) => ({ ...at('2026-01-01T00:00:00Z'), time }))

  it('Yahoo stamps the bars on Sunday; they move back to Friday', () => {
    expect(taipei(bars[0]!)).toBe('2026-12-06 15:01')
    const fixed = realignNightBars(bars, new Set())
    expect(taipei(fixed[0]!)).toBe('2026-12-04 15:01')
    expect(taipei(fixed.at(-1)!)).toBe('2026-12-04 16:08')
  })
})

describe('realignNightBars (synthetic)', () => {
  it('leaves Monday-to-Thursday nights and day-session bars alone', () => {
    const bars = [
      at('2026-12-02T15:30:00+08:00'),
      at('2026-12-03T02:00:00+08:00'),
      at('2026-12-07T09:00:00+08:00'),
    ]
    expect(realignNightBars(bars, new Set())).toEqual(bars)
  })

  it('moves the after-midnight part of a weekend-stamped night too', () => {
    // Sunday 15:00 → Monday 03:00 label = Friday night → Saturday 03:00.
    expect(taipei(realignNightBars([at('2026-12-07T03:00:00+08:00')], new Set())[0]!)).toBe(
      '2026-12-05 03:00',
    )
  })

  it('skips holidays when looking for the real night', () => {
    // Thursday 12/10 is a holiday: the night before Friday is stamped Thursday, really Wednesday.
    const fixed = realignNightBars([at('2026-12-10T16:00:00+08:00')], new Set(['2026-12-10']))
    expect(taipei(fixed[0]!)).toBe('2026-12-09 16:00')
  })
})

describe('realignFuturesNights', () => {
  const sunday = [at('2026-12-06T07:01:00Z')] // 15:01 Taipei, stamped on Sunday

  it('redates futures minute series only', () => {
    const data = { 'fut:WTX&': sunday, 'tse:2330': sunday } as const
    const fixed = realignFuturesNights(data, '1m', new Set())
    expect(taipei(fixed['fut:WTX&']![0]!)).toBe('2026-12-04 15:01')
    expect(fixed['tse:2330']).toBe(sunday)
  })

  it('leaves daily and monthly series alone', () => {
    for (const period of ['d', 'm'] as const) {
      expect(realignFuturesNights({ 'fut:WTX&': sunday }, period, new Set())['fut:WTX&']).toBe(
        sunday,
      )
    }
  })
})
