import { describe, expect, it } from 'vitest'

import type { MarketDay } from '../../domain/market-day'
import type { MarketSheet } from '../../domain/market-sheet'
import { daysNeeded, holds, valueOn, type Condition } from './condition'
import type { StockHistory } from './history'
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

type Margin = Partial<
  Record<
    'balance' | 'limit' | 'marginable' | 'short' | 'shortLimit' | 'shortable' | 'offset',
    number
  >
>
/** 1101 by day; `null` leaves it out of that day's sheet. */
const credit = (days: (Margin | null)[]): MarketSheet[] =>
  days.map((own, i) => {
    const may = { limit: 5000, marginable: 1, shortLimit: 5000, shortable: 1 }
    const all = { ...may, balance: 0, short: 0, offset: 0 }
    const figures = Object.entries({ ...all, ...own })
    return {
      sheet: 'margin',
      venue: 'tse',
      date: DATES[i]!,
      codes: own ? ['1101'] : [],
      columns: Object.fromEntries(figures.map(([k, v]) => [k, Float64Array.from(own ? [v] : [])])),
    }
  })
const marginOf = (days: (Margin | null)[]) =>
  sheetSeries('margin', credit(days), market({ 1101: BUSY })).get('1101')!
const met = (own: ReturnType<typeof marginOf>, feature: string, slots = {}) =>
  holds({ feature, slots }, own, LAST)

const reach = (feature: string, slots = {}) => daysNeeded({ feature, slots }, 'margin')

describe('margin trading', () => {
  it('compares what is open with days ago, by share and by size', () => {
    const own = marginOf([1000, 1010, 1030, 1060, 1100].map((balance) => ({ balance })))
    const up = (ratio: number, lots: number) => met(own, 'margin-up', { days: 4, ratio, lots })
    expect([up(0.1, 100), up(0.11, 0), up(0.1, 101)]).toEqual([true, false, false])
    expect(met(own, 'margin-down', { days: 4, ratio: 0.01, lots: 0 })).toBe(false)
    expect(met(own, 'margin-rising', { days: 4 })).toBe(true)
    // Sold short is another figure, of which there is none.
    expect(met(own, 'short-rising', { days: 2 })).toBe(false)
  })

  it('counts a size the right way round for less of it', () => {
    const own = marginOf([500, 450, 450, 400, 300].map((short) => ({ short })))
    const down = (lots: number) => met(own, 'short-down', { days: 4, ratio: 0.4, lots })
    expect([down(200), down(201)]).toEqual([true, false])
    // A day of no change ends the run.
    expect([2, 3].map((days) => met(own, 'short-falling', { days }))).toEqual([true, false])
  })

  it('takes selling short from none at all for growth, and none after none for no change', () => {
    const grown = marginOf([0, 0, 0, 0, 133].map((short) => ({ short })))
    expect(met(grown, 'short-up', { days: 4, ratio: 1, lots: 100 })).toBe(true)
    const none = marginOf([{}, {}, {}, {}, {}])
    expect(met(none, 'short-up', { days: 4, ratio: 0.1, lots: 0 })).toBe(false)
    expect(met(none, 'short-to-margin-high')).toBe(false)
  })

  it('knows a stock without margin trading to meet none of it, 使用率低 neither', () => {
    // As 1310, which may not be bought on margin any more but still has some.
    const stopped = marginOf(
      DATES.map(() => ({ balance: 7, limit: 0, marginable: 0, shortLimit: 0, shortable: 0 })),
    )
    for (const own of [marginOf([null, null, null, null, null]), stopped]) {
      const ids = ['margin-use-low', 'margin-use-high', 'margin-allowed', 'short-allowed']
      expect(ids.map((id) => met(own, id))).toEqual([false, false, false, false])
      expect(met(own, 'margin-down', { days: 4, ratio: 0.1, lots: 0 })).toBe(false)
    }
    // Taken off the list on the last day: on the day before it still could be.
    const gone = marginOf([{}, {}, {}, {}, null])
    expect(met(gone, 'margin-allowed')).toBe(false)
    expect(holds({ feature: 'margin-allowed' }, gone, DATES.at(-2)!)).toBe(true)
    const used = marginOf(DATES.map(() => ({ balance: 250, short: 100, shortable: 0 })))
    expect(met(used, 'margin-use-low', { ratio: 0.05 })).toBe(true)
    expect(met(used, 'margin-use-low', { ratio: 0.04 })).toBe(false)
    const ratio = (value: number) => met(used, 'short-to-margin-high', { value })
    expect([ratio(0.4), ratio(0.41)]).toEqual([true, false])
    const shortUse = (least: number) => met(used, 'short-use-high', { ratio: least })
    expect([shortUse(0.02), shortUse(0.021)]).toEqual([true, false])
    expect([met(used, 'margin-allowed'), met(used, 'short-allowed')]).toEqual([true, false])
  })

  it('tells what was offset within the day', () => {
    const own = marginOf(DATES.map(() => ({ balance: 900, short: 800, offset: 10 })))
    const offset = (value: number) => met(own, 'margin-offset', { value })
    expect([offset(10), offset(11)]).toEqual([true, false])
  })

  it('does not know how one changed that has it only since', () => {
    const own = marginOf([null, null, null, { balance: 10 }, { balance: 900 }])
    expect(met(own, 'margin-up', { days: 4, ratio: 0.1, lots: 0 })).toBeNull()
    expect(met(own, 'margin-up', { days: 1, ratio: 0.1, lots: 0 })).toBe(true)
  })

  it('takes as many days as each condition reads', () => {
    expect(reach('margin-up', { days: 5 })).toBe(6)
    expect(reach('short-falling', { days: 3 })).toBe(4)
    expect(reach('margin-surge', { days: 5 })).toBe(65)
    expect(reach('margin-use-high')).toBe(1)
  })
})

/** Shares of 1101 day-traded, by day; `null` where it may not be. */
const traded = (shares: (number | null)[]): MarketSheet[] =>
  shares.map((one, i) => ({
    sheet: 'dayTrades',
    venue: 'tse',
    date: DATES[i]!,
    codes: one === null ? [] : ['1101'],
    columns: { shares: Float64Array.from(one === null ? [] : [one]) },
  }))

const dayTraded = (shares: (number | null)[], volumes = BUSY) =>
  sheetSeries('dayTrades', traded(shares), market({ 1101: volumes })).get('1101')!

// 66 days, each a little off the one before; `end` is the last.
const series = (end: number) => [...Array.from({ length: 65 }, (_, i) => 1000 + (i % 2) * 10), end]
const flat = series(1000)
const both = (balance: number[], short: number[]): StockHistory => {
  const date = balance.map((_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10))
  const none = balance.map(() => 0)
  const rest = { limit: none, marginable: none, shortLimit: none, shortable: none, offset: none }
  return { margin: { date, balance, rest: { ...rest, short } } }
}
const largest = (history: StockHistory, feature: string, lots = 0) =>
  holds({ feature, slots: { days: 5, lots } }, history, history.margin!.date.at(-1)!)
const LARGEST = ['margin-surge', 'margin-drop', 'short-surge', 'short-drop']
const metOf = (history: StockHistory) => LARGEST.filter((id) => largest(history, id))

describe('the largest change in 60 days', () => {
  it('is of what is bought on margin or sold short, and up or down', () => {
    expect(metOf(both(series(1200), flat))).toEqual(['margin-surge'])
    expect(metOf(both(series(800), flat))).toEqual(['margin-drop'])
    expect(metOf(both(flat, series(1200)))).toEqual(['short-surge'])
    expect(metOf(both(flat, series(800)))).toEqual(['short-drop'])
  })

  it('takes a size where one is asked for', () => {
    // From 1,000 five days earlier, or from 1,010.
    const change = 1200 - series(1200).at(-6)!
    const grown = both(series(1200), flat)
    expect([
      largest(grown, 'margin-surge', change),
      largest(grown, 'margin-surge', change + 1),
    ]).toEqual([true, false])
  })
})

const reachOfDayTrades = (feature: string, slots = {}) =>
  daysNeeded({ feature, slots }, 'dayTrades')

describe('day trades', () => {
  it('measures them against all trading of the same days', () => {
    // 60% of the last day; 26% of the five together.
    const own = dayTraded([1e6, 2e6, 3e6, 1e6, 6e6])
    const high = (days: number, share: number) => met(own, 'day-trade-high', { days, share })
    expect([high(1, 0.6), high(1, 0.61)]).toEqual([true, false])
    expect([high(5, 0.26), high(5, 0.27)]).toEqual([true, false])
    const lots = (days: number, least: number) => met(own, 'day-trade-lots', { days, lots: least })
    expect([lots(1, 6000), lots(1, 6001), lots(5, 2600), lots(5, 2601)]).toEqual([
      true,
      false,
      true,
      false,
    ])
  })

  it('takes the days it adds up', () => {
    expect(reachOfDayTrades('day-trade-high', { days: 5 })).toBe(5)
    expect(reachOfDayTrades('day-trade-lots', { days: 10 })).toBe(10)
    expect(reachOfDayTrades('day-trade-allowed')).toBe(1)
  })

  it('has none of a stock that may not be, and cannot tell of one that did not trade', () => {
    const barred = dayTraded([5e6, 5e6, 5e6, null, null])
    expect(met(barred, 'day-trade-allowed')).toBe(false)
    expect(met(barred, 'day-trade-high', { days: 1, share: 0.01 })).toBe(false)
    expect(met(barred, 'day-trade-high', { days: 5, share: 0.3 })).toBe(true)
    const still = dayTraded([5e6, 5e6, 5e6, 5e6, 0], BUSY.with(4, NaN))
    expect(met(still, 'day-trade-allowed')).toBe(true)
    expect(met(still, 'day-trade-low', { days: 1, share: 0.1 })).toBeNull()
  })
})
