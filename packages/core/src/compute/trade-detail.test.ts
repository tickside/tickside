import { describe, expect, it } from 'vitest'

import type { TradeSnapshot, VolumeProfile } from '../domain/trade-detail'
import { mergeSnapshots, summarizeVolumeProfile } from './trade-detail'

const row = (time: number, price = 100, volume = 1): TradeSnapshot => ({
  time,
  price,
  change: 0,
  volume,
})

describe('mergeSnapshots', () => {
  it('joins overlapping pages newest first, each row once', () => {
    // Page 2 was fetched after two rows arrived, so it starts two rows into page 1's end.
    const page1 = [row(60), row(55), row(50), row(45)]
    const page2 = [row(50), row(45), row(40), row(35)]
    expect(mergeSnapshots(page1, page2).map((r) => r.time)).toEqual([60, 55, 50, 45, 40, 35])
  })

  it('lets a later page refresh a row it repeats, and orders pages given out of order', () => {
    const merged = mergeSnapshots([row(40), row(35)], [row(45, 101, 3), row(40, 100, 9)])
    expect(merged.map((r) => [r.time, r.volume])).toEqual([
      [45, 3],
      [40, 9],
      [35, 1],
    ])
  })
})

const day: VolumeProfile = {
  period: 'day',
  date: '2026-12-11',
  bins: [
    { from: 2030, to: 2030, volume: 141 },
    { from: 2025, to: 2025, volume: 1848 },
    { from: 2010, to: 2010, volume: 5975 },
    { from: 2005, to: 2005, volume: 2911 },
    { from: 2000, to: 2000, volume: 1063 },
  ],
  support: null,
  resistance: null,
}

describe('summarizeVolumeProfile', () => {
  it('totals the bins and finds the busiest price', () => {
    const summary = summarizeVolumeProfile(day)
    expect(summary.total).toBe(11_938)
    expect(summary.peak).toEqual({ from: 2010, to: 2010, volume: 5975 })
    expect(summary.around).toBeNull()
  })

  it('splits the volume above, at and below the price', () => {
    expect(summarizeVolumeProfile(day, 2005).around).toEqual({
      above: 141 + 1848 + 5975,
      at: 2911,
      below: 1063,
    })
    // A price between traded levels has nothing at it.
    expect(summarizeVolumeProfile(day, 2020).around).toEqual({
      above: 141 + 1848,
      at: 0,
      below: 5975 + 2911 + 1063,
    })
  })

  it('counts a range containing the price as at it, and prefers the higher bin on a tie', () => {
    const quarter: VolumeProfile = {
      period: 'quarter',
      date: '2026-12-11',
      bins: [
        { from: 2095, to: 2155, volume: 500 },
        { from: 2035, to: 2090, volume: 500 },
        { from: 1970, to: 2030, volume: 200 },
      ],
      support: 1990,
      resistance: 2150,
    }
    const summary = summarizeVolumeProfile(quarter, 2040)
    expect(summary.peak).toEqual({ from: 2095, to: 2155, volume: 500 })
    expect(summary.around).toEqual({ above: 500, at: 500, below: 200 })
  })

  it('has no peak when nothing traded', () => {
    expect(summarizeVolumeProfile({ ...day, bins: [] })).toEqual({
      total: 0,
      peak: null,
      around: null,
    })
  })
})
