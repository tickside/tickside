import { describe, expect, it } from 'vitest'

import type { FuturesInstitutional, FuturesPosition } from '../domain/chips'
import { optionsBias, percentileRank, summarizeFuturesInstitutional } from './derivatives'

const pos = (openNet: number, tradedNet = 0): FuturesPosition => ({
  tradedNet,
  openLong: 0,
  openShort: 0,
  openNet,
  openNetValue: openNet * 1000,
})
const day = (date: string, foreign: number): FuturesInstitutional => ({
  date,
  contract: '臺股期貨',
  foreign: pos(foreign),
  trust: pos(0),
  dealer: pos(0),
})

describe('percentileRank', () => {
  it('places the value among the history, ties counted half', () => {
    expect(percentileRank([1, 2, 3, 4, 5], 5)).toBe(1)
    expect(percentileRank([1, 2, 3, 4, 5], 1)).toBe(0)
    expect(percentileRank([1, 2, 3, 4, 5], 3)).toBe(0.5)
    expect(percentileRank([5], 5)).toBeNull()
  })
})

describe('summarizeFuturesInstitutional', () => {
  // Foreign net short deepening for three days, after a rise.
  const history = [
    day('2026-12-01', -90_000),
    day('2026-12-02', -95_000),
    day('2026-12-03', -100_000),
    day('2026-12-04', -103_586),
    day('2026-12-07', -96_978),
  ]

  it('reports changes, the run of rises or falls, and the percentile', () => {
    const summary = summarizeFuturesInstitutional(history)!
    expect(summary).toMatchObject({ date: '2026-12-07', historyFrom: '2026-12-01', historyDays: 5 })
    expect(summary.foreign).toMatchObject({
      openNet: -96_978,
      openNetChange1: 6608,
      openNetChange5: null,
      changeStreak: 1,
      // Two of the other four days (−100,000 and −103,586) are lower: 2 ÷ 4.
      percentile: 0.5,
    })
    const before = summarizeFuturesInstitutional(history.slice(0, 4))!
    expect(before.foreign.changeStreak).toBe(-3)
    expect(before.foreign.percentile).toBe(0)
  })
})

const valued = (value: number): FuturesPosition => ({ ...pos(0), openNetValue: value })

describe('optionsBias', () => {
  it('leans bullish when net long call value exceeds net long put value', () => {
    const bias = optionsBias({
      date: '2026-12-04',
      call: { foreign: valued(1_300_000_000), trust: valued(0), dealer: valued(0) },
      put: { foreign: valued(-200_000_000), trust: valued(0), dealer: valued(0) },
    })
    // Long calls worth 13 億 and short puts (−2 億) both lean bullish: 15 億.
    expect(bias.foreign.bullishValue).toBe(1_500_000_000)
  })
})
