import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '../../domain/instrument'
import type { StockRows } from '../../domain/stock-rows'
import type { Condition } from '../stock-features/condition'
import type { StockHistory } from '../stock-features/history'
import { bonusesOf, type Judged } from './judge'
import { afterNarrowing, countByStock, narrowed, type KnownRows } from './narrow'
import { NO_STAGES, type Screening } from './result'

const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29']
const LAST = DAYS.at(-1)!
const id = (code: number) => `tse:${code}` as InstrumentId
const ids = (...codes: number[]) => new Set(codes.map(id))

/** 100 lots traded on each day. */
const history: StockHistory = {
  prices: {
    date: DAYS,
    high: DAYS.map(() => 10),
    low: DAYS.map(() => 10),
    close: DAYS.map(() => 10),
    volume: DAYS.map(() => 100),
  },
}
const rows = (date: string[], ...value: number[]): StockRows => ({
  date: date.slice(-value.length),
  value,
  asked: 0,
})
const net = (...value: number[]) => rows(DAYS, ...value)
const knownOf = (brokers: Record<number, StockRows>, holders = {}): KnownRows => ({
  brokers: new Map(Object.entries(brokers).map(([code, own]) => [id(Number(code)), own])),
  holders: new Map(
    Object.entries<StockRows>(holders).map(([code, own]) => [id(Number(code)), own]),
  ),
})
const TRADED = { code: '', close: 10, change: 0, limit: null, volume: 1, turnover: 1 }
const judgedOf = (met: number[], allBut: number[][] = []): Judged => {
  const codes = [1101, 1102, 1103, 1104, 1105]
  return {
    day: LAST,
    stocks: new Map(codes.map((code) => [String(code), history])),
    days: DAYS.length,
    traded: new Map(codes.map((code) => [id(code), TRADED])),
    met: ids(...met),
    allBut: allBut.map((own) => ids(...own)),
    alone: allBut.map(() => 4),
    unknown: ids(1105),
  }
}

const OTHER: Condition = { feature: 'above-ma' }
const RUN: Condition = { feature: 'brokers-buy-run', slots: { days: 3 } }
const SHARE: Condition = { feature: 'brokers-buying', slots: { days: 2, share: 0.1 } }

const gain = (points: number): Condition => ({
  feature: 'holders-gain',
  slots: { weeks: 2, points },
})

const screening = (codes: number[], more: Partial<Screening> = {}): Screening => ({
  date: LAST,
  rows: codes.map((code) => ({
    ...TRADED,
    id: id(code),
    bars: null,
    match: null,
    bonuses: [],
  })),
  closest: false,
  total: 5,
  unknown: 0,
  alone: [],
  without: [],
  candidates: null,
  stages: NO_STAGES,
  industries: [{ name: '水泥工業', count: codes.length }],
  ...more,
})

describe('narrowed', () => {
  it('keeps of those that meet the rest who meets it too, and leaves out who is not known', () => {
    const known = knownOf({ 1101: net(5, 5, 5), 1102: net(5, -5, 5), 1104: net(5, 5, 5) })
    const { met, unknown, alone } = narrowed(
      judgedOf([1101, 1102, 1103], [[1104]]),
      [OTHER, RUN],
      known,
    )
    expect(met).toEqual(ids(1101))
    // 1103 has not been asked about; 1102 is told, and out.
    expect(unknown).toEqual(ids(1103, 1105))
    expect(alone).toEqual([4, 1])
  })

  it('says of each condition what it alone keeps out, in the order they were given', () => {
    const known = knownOf({ 1101: net(1, 1, 1), 1102: net(-90, 50, 50), 1103: net(-1, -1, -1) })
    // 1101 buys on and on but little, 1102 much but for two days only, 1103 neither.
    const judged = judgedOf([1101, 1102, 1103], [[1104]])
    const { met, allBut } = narrowed(judged, [RUN, OTHER, SHARE], known)
    expect(met.size).toBe(0)
    expect(allBut).toEqual([ids(1102), ids(), ids(1101)])
  })

  it('takes the share of all trading as the closes tell it', () => {
    const known = knownOf({ 1101: net(10, 10), 1102: net(10, 9) })
    expect(narrowed(judgedOf([1101, 1102]), [SHARE], known).met).toEqual(ids(1101))
  })

  it('does not take a day before for the one judged', () => {
    const late = rows(DAYS.slice(0, -1), 5, 5, 5)
    const { met, unknown } = narrowed(judgedOf([1101]), [RUN], knownOf({ 1101: late }))
    expect([met, unknown]).toEqual([ids(), ids(1101, 1105)])
  })

  it('goes by the last week there is, whatever the day', () => {
    const weeks = rows(['2026-12-11', '2026-12-18', '2026-12-24'], 0.5, 0.505, 0.512)
    const known = knownOf({}, { 1101: weeks })
    expect(narrowed(judgedOf([1101]), [gain(0.01)], known).met).toEqual(ids(1101))
    expect(narrowed(judgedOf([1101]), [gain(0.02)], known).met).toEqual(ids())
  })

  it('tells bonuses on it too, and keeps none out for them', () => {
    const own = narrowed(judgedOf([1101, 1102], [[]]), [OTHER], knownOf({ 1101: net(5, 5, 5) }))
    expect(own.met).toEqual(ids(1101, 1102))
    const bonuses = bonusesOf(own, [RUN], () => true)
    expect([bonuses.get(id(1101)), bonuses.get(id(1102))]).toEqual([[true], [null]])
  })
})

describe('countByStock', () => {
  it('counts only once every stock that traded has been asked about', () => {
    const some = { 1101: net(5, 5, 5), 1102: net(1, 1, 1), 1103: net(-1), 1104: net(5) }
    const judged = judgedOf([])
    expect(countByStock(judged, RUN, knownOf(some), ['brokers'])).toBeUndefined()
    // One the source has nothing of has been asked about as well.
    const all = knownOf({ ...some, 1105: net() })
    expect(countByStock(judged, RUN, all, ['brokers'])).toBe(2)
  })

  it('does not count by a day before the one judged, as if none met it', () => {
    const old = rows(DAYS.slice(0, -1), 5, 5, 5)
    const all = knownOf({ 1101: old, 1102: old, 1103: old, 1104: old, 1105: old })
    expect(countByStock(judgedOf([]), RUN, all, ['brokers'])).toBeUndefined()
  })
})

describe('afterNarrowing', () => {
  const conditions = [RUN, OTHER]

  it('says only what it knows: not what is in stocks nobody asked about', () => {
    const before = screening([1101, 1102], { without: [30] })
    const own = screening([], { without: [2, 0] })
    expect(afterNarrowing(before, own, conditions)).toMatchObject({
      candidates: 2,
      without: [2, 0],
      industries: [],
    })
  })

  it('says what there would be to ask about, while the others leave nothing', () => {
    const own = afterNarrowing(screening([], { without: [30] }), screening([]), conditions)
    expect([own.candidates, own.without]).toEqual([0, [0, 30]])
  })

  it('does not take those that only come nearest for ones to ask about', () => {
    const before = screening([1101], { closest: true })
    expect(afterNarrowing(before, screening([]), conditions).candidates).toBe(0)
  })

  it('does not list the nearest of those that happen to be known', () => {
    const own = screening([1103], { closest: true })
    const { rows: listed, closest } = afterNarrowing(screening([1101]), own, conditions)
    expect([listed, closest]).toEqual([[], false])
  })
})
