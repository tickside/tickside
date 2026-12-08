import { describe, expect, it } from 'vitest'

import type { StockInstitutionalDay, StockMarginDay } from '../domain/chips'
import {
  buyingStreak,
  CHIP_SERIES_DAYS,
  institutionalSeries,
  latestNet,
  marginChange,
  marginSeries,
  seriesDate,
} from './chip-series'

const flow = (net: number) => ({ buy: Math.max(net, 0), sell: Math.max(-net, 0), net })
const day = (date: string, foreign: number, trust: number): StockInstitutionalDay => ({
  date,
  foreign: flow(foreign),
  trust: flow(trust),
  dealer: flow(0),
  total: flow(foreign + trust),
  foreignHolding: null,
})
const credit = (date: string, balance: number): StockMarginDay => ({
  date,
  margin: { buy: 0, sell: 0, repay: 0, balance, limit: 0 },
  short: { buy: 0, sell: 0, repay: 0, balance: 0, limit: 0 },
  offset: 0,
  lending: { sell: 0, repay: 0, balance: 0 },
})

describe('chip series', () => {
  const days = [
    day('2026-12-01', -500, 10),
    day('2026-12-02', 300, 20),
    day('2026-12-03', 200, -5),
    day('2026-12-04', 1200, -8),
  ]
  const series = institutionalSeries(days)!

  it('keeps each group’s daily net, latest last', () => {
    expect(seriesDate(series)).toBe('2026-12-04')
    expect(latestNet(series, 'foreign')).toBe(1200)
    expect(latestNet(series, 'trust')).toBe(-8)
  })

  it('counts buying days as positive and selling days as negative', () => {
    expect(buyingStreak(series, 'foreign')).toBe(3)
    expect(buyingStreak(series, 'trust')).toBe(-2)
  })

  it('measures the latest day’s margin change', () => {
    const margin = marginSeries([credit('2026-12-03', 1000), credit('2026-12-04', 1350)])!
    expect(marginChange(margin)).toBe(350)
    expect(marginChange(marginSeries([credit('2026-12-04', 1350)])!)).toBeNull()
  })

  it('keeps the last 60 days and nothing for no days', () => {
    const many = Array.from({ length: 70 }, (_, i) => day(`d${String(i).padStart(2, '0')}`, i, 0))
    expect(institutionalSeries(many)!.foreign).toHaveLength(CHIP_SERIES_DAYS)
    expect(institutionalSeries(many)!.foreign.at(-1)).toBe(69)
    expect(institutionalSeries([])).toBeNull()
  })
})
