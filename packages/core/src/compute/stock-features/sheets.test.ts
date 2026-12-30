import { describe, expect, it } from 'vitest'

import type { MarketDay } from '../../domain/market-day'
import type { MarketSheet } from '../../domain/market-sheet'
import { holds, valueOn, type Condition } from './condition'
import { sheetSeries } from './sheets'

const DATES = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29']
const LAST = DATES.at(-1)!

/** Closes of 10 throughout; `volumes` in shares, `NaN` for a day without a trade. */
const market = (volumes: Record<string, number[]>): MarketDay[] =>
  DATES.map((date, i) => {
    const codes = Object.keys(volumes)
    const volume = Float64Array.from(codes, (code) => volumes[code]![i]!)
    const price = volume.map((one) => (Number.isNaN(one) ? NaN : 10))
    const same = { open: price, high: price, low: price, close: price, turnover: volume }
    return { venue: 'tse', date, codes, volume, ...same }
  })
/** Foreign net buying in shares; `null` leaves the stock out of that day's sheet. */
const flows = (nets: Record<string, (number | null)[]>): MarketSheet[] =>
  DATES.map((date, i) => {
    const codes = Object.keys(nets).filter((code) => nets[code]![i] !== null)
    const foreign = Float64Array.from(codes, (code) => nets[code]![i]!)
    const columns = { foreign, trust: foreign.map(() => 0), total: foreign }
    return { sheet: 'institutional', venue: 'tse', date, codes, columns }
  })
const BUSY = Array.from({ length: 5 }, () => 10_000_000)
const ran = (days: number): Condition => ({
  feature: 'foreign-buy-run',
  slots: { days, times: 0 },
})

describe('sheetSeries', () => {
  it('counts lots as a stock’s own page does, halves away from zero', () => {
    const nets = { 2330: [1500, -1500, 499, -499, 2499] }
    const own = sheetSeries('institutional', flows(nets), market({ 2330: BUSY })).get('2330')!
    expect(Array.from(own.institutional!.foreign)).toEqual([2, -2, 0, -0, 2])
  })

  it('takes a stock left out of the sheet for one nobody bought, if it traded', () => {
    const nets = { 1101: [9e6, 9e6, null, 9e6, 9e6], 1102: [9e6, 9e6, 9e6, 9e6, 9e6] }
    const days = market({ 1101: BUSY, 1102: BUSY })
    const all = sheetSeries('institutional', flows(nets), days)
    expect(holds(ran(3), all.get('1101')!, LAST)).toBe(false)
    expect(holds(ran(3), all.get('1102')!, LAST)).toBe(true)
  })

  it('ends a run at a day without a trade, however many days there are', () => {
    // 3557 on 2026-12-24: 0 at Yahoo too, which its own page goes by.
    const nets = { 1101: [9e6, 9e6, null, 9e6, 9e6] }
    const days = market({ 1101: BUSY.with(2, NaN) })
    const on = (kept: number) =>
      sheetSeries('institutional', flows(nets).slice(-kept), days.slice(-kept)).get('1101')!
    for (const kept of [3, 4, 5]) expect(holds(ran(3), on(kept), LAST)).toBe(false)
    expect(holds(ran(2), on(5), LAST)).toBe(true)
  })

  it('has nothing of a stock from before it was listed', () => {
    const days = market({ 1101: [NaN, NaN, 1e7, NaN, 1e7] })
    const own = sheetSeries('institutional', flows({ 1101: [null, null, null, null, 9e6] }), days)
    expect(own.get('1101')!.institutional!.date).toEqual(DATES.slice(2))
  })

  it('goes back no further than a missing sheet, and ends with the last there is', () => {
    const days = market({ 1101: BUSY })
    const sheets = flows({ 1101: [9e6, 9e6, 9e6, 9e6, 9e6] })
    const datesOf = (kept: typeof sheets) =>
      sheetSeries('institutional', kept, days).get('1101')?.institutional?.date
    expect(datesOf(sheets.toSpliced(2, 1))).toEqual(DATES.slice(3))
    expect(datesOf(sheets.slice(0, 4))).toEqual(DATES.slice(0, 4))
    expect(datesOf([])).toBeUndefined()
  })

  it('measures the net buying against all trading of the same days', () => {
    const nets = { 1101: [0, 0, 1e6, 0, 2e6] }
    const own = sheetSeries('institutional', flows(nets), market({ 1101: BUSY })).get('1101')!
    const share = (days: number) =>
      valueOn({ metric: 'flow-share', params: { group: 'foreign', days } }, own, LAST)
    expect(share(1)).toBeCloseTo(0.2, 9)
    expect(share(3)).toBeCloseTo(0.1, 9)
  })

  it('tells buying from selling, and the three groups from each of them', () => {
    const days = market({ 1101: BUSY })
    const sheets = DATES.map((date): MarketSheet => ({
      sheet: 'institutional',
      venue: 'tse',
      date,
      codes: ['1101'],
      columns: {
        foreign: Float64Array.of(-4e6),
        trust: Float64Array.of(1e6),
        total: Float64Array.of(-3e6),
      },
    }))
    const own = sheetSeries('institutional', sheets, days).get('1101')!
    const is = (feature: string, share: number) =>
      holds({ feature, slots: { days: 5, share } }, own, LAST)
    expect([is('foreign-sell-share', 0.4), is('foreign-sell-share', 0.41)]).toEqual([true, false])
    expect([is('trust-buy-share', 0.1), is('trust-buy-share', 0.11)]).toEqual([true, false])
    expect([is('total-sell-share', 0.3), is('total-sell-share', 0.31)]).toEqual([true, false])
    expect([is('foreign-buy-share', 0.01), is('trust-sell-share', 0.01)]).toEqual([false, false])
  })

  it('takes no share of more than all there was, where a stock hardly trades', () => {
    const nets = { 1101: [0, 0, 0, 0, 500] }
    const own = sheetSeries('institutional', flows(nets), market({ 1101: BUSY.map(() => 600) }))
    const share = { metric: 'flow-share', params: { group: 'foreign', days: 1 } }
    expect(valueOn(share, own.get('1101')!, LAST)).toBeCloseTo(500 / 600, 9)
  })

  it('tells much held from little', () => {
    const columns = { foreign: Float64Array.of(0.2) }
    const sheets: MarketSheet[] = [
      { sheet: 'ownership', venue: 'tse', date: LAST, codes: ['1101'], columns },
    ]
    const own = sheetSeries('ownership', sheets, market({ 1101: BUSY })).get('1101')!
    const is = (feature: string, ratio: number) => holds({ feature, slots: { ratio } }, own, LAST)
    expect([is('foreign-holding-high', 0.2), is('foreign-holding-high', 0.21)]).toEqual([
      true,
      false,
    ])
    expect([is('foreign-holding-low', 0.2), is('foreign-holding-low', 0.19)]).toEqual([true, false])
  })

  it('tells how much more foreigners hold than days ago', () => {
    const held = [0.3, 0.31, 0.32, 0.33, 0.35]
    const sheets = DATES.map((date, i): MarketSheet => ({
      sheet: 'ownership',
      venue: 'tse',
      date,
      codes: ['1101'],
      columns: { foreign: Float64Array.of(held[i]!) },
    }))
    const own = sheetSeries('ownership', sheets, market({ 1101: BUSY })).get('1101')!
    const rising = (days: number, points: number) =>
      holds({ feature: 'foreign-holding-rising', slots: { days, points } }, own, LAST)
    expect(rising(4, 0.05)).toBe(true)
    expect(rising(4, 0.051)).toBe(false)
    expect(rising(5, 0.001)).toBeNull()
  })
})
