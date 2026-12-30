import { describe, expect, it } from 'vitest'

import type { Candle } from '../../domain/candle'
import { instrumentId, type InstrumentId } from '../../domain/instrument'
import type { ListingVenue, MarketDay } from '../../domain/market-day'
import { chartOf } from '../patterns/patterns'
import { follow } from '../patterns/fixtures'
import type { Drawing } from '../patterns/outline'
import { finderOf, type Shape } from '../patterns/search'
import { COMPANY_READERS } from '../stock-features/companies'
import type { Condition } from '../stock-features/condition'
import { marketHistories, pricesOf } from '../stock-features/screen'
import { hourlyCharts, type Charts } from './charts'
import { bonusesOf, countAlone, informed, judge, type Judged } from './judge'
import { matchesIn, screeningOf, type ScreenedVenue } from './result'

const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)
const LENGTH = 30
const LAST = dateOf(LENGTH - 1)
/** Closes of 100 up to the last ones given; `NaN` for no trade. */
const ending = (...closes: number[]) => [
  ...Array.from({ length: LENGTH - closes.length }, () => 100),
  ...closes,
]
const marketOf = (venue: ListingVenue, closes: Record<string, number[]>) => {
  const codes = Object.keys(closes)
  const days = Array.from({ length: LENGTH }, (_, n): MarketDay => {
    const own = Float64Array.from(codes, (code) => closes[code]![n]!)
    const rest = { open: own, high: own, low: own, close: own }
    // The code itself for a turnover, so that each has its own.
    const turnover = Float64Array.from(codes, Number)
    return { venue, date: dateOf(n), codes, ...rest, volume: own, turnover }
  })
  const histories = [...marketHistories(days, [])]
  return {
    days,
    stocks: new Map(histories.map(([code, daily]) => [code, pricesOf(daily)])),
    adjustments: [],
  }
}

const ABOVE: Condition = { feature: 'above-ma', slots: { days: 20 } }
const ROSE: Condition = { feature: 'gain', slots: { days: 1, ratio: 0.08 } }
const always = () => true
const judged = (
  venue: ListingVenue,
  closes: Record<string, number[]>,
  conditions: readonly Condition[],
  { day = LAST, isTold = always }: { day?: string; isTold?: (one: Condition) => boolean } = {},
) => judge(venue, marketOf(venue, closes), { day, conditions, isTold })

describe('judge', () => {
  const closes = { 1101: ending(110), 1102: ending(105), 1103: ending(90), 1104: ending(NaN) }

  it('has all that traded when nothing is asked, and those that meet it all otherwise', () => {
    expect([...judged('tse', closes, []).met].toSorted()).toEqual([
      'tse:1101',
      'tse:1102',
      'tse:1103',
    ])
    const { met, allBut, alone, unknown } = judged('tse', closes, [ABOVE, ROSE])
    expect([...met]).toEqual(['tse:1101'])
    expect(alone).toEqual([2, 1])
    expect(allBut.map((ids) => [...ids])).toEqual([[], ['tse:1102']])
    expect([...unknown]).toEqual(['tse:1104'])
  })

  it('knows nothing of a condition whose days are not there, rather than that none meets it', () => {
    const { met, unknown } = judged('tse', closes, [ABOVE], { isTold: () => false })
    expect([met.size, unknown.size]).toEqual([0, 4])
    const all = judged('tse', closes, [])
    const [told, not] = [always, () => false].map((isTold) => bonusesOf(all, [ABOVE], isTold))
    expect(told!.get('tse:1103')).toEqual([false])
    expect(not!.get('tse:1103')).toEqual([null])
  })

  it('goes by the day before when asked to, on its closes and on its days', () => {
    const before = judged('tse', { 1101: ending(110, 90) }, [ABOVE], { day: dateOf(LENGTH - 2) })
    expect(before.traded.get('tse:1101')?.close).toBe(110)
    expect([before.met.size, before.days]).toEqual([1, LENGTH - 1])
  })

  it('has nothing traded on a day there are no closes of', () => {
    expect(judged('tse', closes, [], { day: dateOf(LENGTH) }).traded.size).toBe(0)
  })

  it('tells none meeting it from none to be told', () => {
    const { stocks } = marketOf('tse', closes)
    expect(countAlone(stocks, LAST, { feature: 'new-high', slots: { days: 20 } })).toBe(2)
    expect(countAlone(stocks, LAST, { feature: 'gain', slots: { days: 1, ratio: 5 } })).toBe(0)
    expect(countAlone(stocks, LAST, { feature: 'cap-large' })).toBeUndefined()
  })

  it('reads what a company is worth at the close of the day judged', () => {
    const { stocks } = marketOf('tse', { 1101: ending(200), 1102: ending(200) })
    const sizes = new Map([[instrumentId('tse', '1101'), { shares: 1e8, capital: 1e9 }]])
    const known = informed('tse', stocks, LAST, [COMPANY_READERS.size(sizes)])
    expect(known.get('1101')!.size!.marketCap[0]).toBe(200 * 1e8)
    expect(known.get('1102')!.size).toBeUndefined()
    expect(informed('tse', stocks, LAST, [])).toBe(stocks)
  })
})

const VALLEY: Drawing = [
  [0, 1],
  [0.5, 0],
  [1, 1],
]
const HILL: Drawing = [
  [0, 0],
  [0.5, 1],
  [1, 0],
]
/** A valley of sorts: too shallow a fall for the one asked for. */
const DIP: Drawing = [
  [0, 0.4],
  [0.5, 0],
  [1, 1],
]
const LINE: Shape = { kind: 'drawing', points: VALLEY }
const OPTIONS = { lengths: [40] }
const chartsOf = (drawings: Record<string, Drawing>): Charts =>
  new Map(
    Object.entries(drawings).map(([code, drawing]) => [
      instrumentId('tse', code),
      chartOf(follow(drawing, 40)),
    ]),
  )
const screening = (
  parts: { judged: Judged; charts?: Charts; bonuses?: ScreenedVenue['bonuses'] }[],
  more: Partial<Parameters<typeof screeningOf>[1]> = {},
) => {
  const shape = more.shape ?? null
  const charts = parts.map((one) => one.charts ?? null)
  const venues = (['tse', 'otc'] as const).slice(0, parts.length)
  return screeningOf(
    venues.map((venue, i) => ({
      venue,
      judged: parts[i]!.judged,
      charts: charts[i]!,
      bonuses: parts[i]!.bonuses ?? null,
    })),
    {
      date: LAST,
      conditions: 0,
      options: OPTIONS,
      matches: shape && matchesIn(charts, finderOf(shape, OPTIONS)!, more.except ?? null),
      stage: null,
      except: null,
      within: [],
      industries: null,
      ...more,
      shape,
    },
  )
}
const idsOf = ({ rows }: ReturnType<typeof screening>) => rows.map(({ id }) => id)

describe('screeningOf', () => {
  const listed = { 1101: ending(110), 1102: ending(105), 1103: ending(90) }

  it('puts both exchanges in one list: bonuses first, then the most traded', () => {
    const tse = judged('tse', listed, [])
    const otc = judged('otc', { 6488: ending(120) }, [])
    expect(idsOf(screening([{ judged: tse }, { judged: otc }]))).toEqual([
      'otc:6488',
      'tse:1103',
      'tse:1102',
      'tse:1101',
    ])
    const bonuses = bonusesOf(tse, [ABOVE, ROSE], always)
    const found = screening([{ judged: tse, bonuses }, { judged: otc }])
    expect(idsOf(found)).toEqual(['tse:1101', 'tse:1102', 'otc:6488', 'tse:1103'])
    expect(found.total).toBe(4)
  })

  it('says how many more each condition keeps out', () => {
    const own = judged('tse', listed, [ABOVE, ROSE])
    const { alone, without } = screening([{ judged: own }], { conditions: 2 })
    expect([alone, without]).toEqual([
      [2, 1],
      [0, 1],
    ])
    // Only those that would be listed.
    const industries = new Map<InstrumentId, string>([['tse:1101', '水泥']])
    const more = { conditions: 2, within: ['水泥'], industries }
    expect(screening([{ judged: own }], more).without).toEqual([0, 0])
  })

  it('finds a shape among those that meet the rest, and cannot tell of one without a chart', () => {
    const charts = chartsOf({ 1101: VALLEY, 1102: HILL })
    const found = screening([{ judged: judged('tse', listed, []), charts }], { shape: LINE })
    expect(idsOf(found)).toEqual(['tse:1101'])
    expect([found.closest, found.unknown]).toEqual([false, 1])
  })

  it('lists what comes nearest to a line that none is like, and never where it was taken from', () => {
    const charts = chartsOf({ 1101: VALLEY, 1102: DIP })
    const part = { judged: judged('tse', listed, []), charts }
    const found = screening([part], { shape: LINE, except: 'tse:1101' })
    expect(found.closest).toBe(true)
    expect(idsOf(found)).toEqual(['tse:1102'])
    // A pattern is either there or not.
    const pattern = { kind: 'pattern', id: 'double-bottom' } as const
    expect(
      screening([{ ...part, charts: chartsOf({ 1101: HILL }) }], { shape: pattern }).closest,
    ).toBe(false)
  })

  it('keeps to the industries picked, and counts them all', () => {
    const industries = new Map<InstrumentId, string>([
      ['tse:1101', '水泥'],
      ['tse:1102', '水泥'],
      ['tse:1103', '食品'],
    ])
    const own = { judged: judged('tse', listed, []) }
    const found = screening([own], { within: ['食品'], industries })
    expect(idsOf(found)).toEqual(['tse:1103'])
    expect(found.industries).toEqual([
      { name: '水泥', count: 2 },
      { name: '食品', count: 1 },
    ])
    // Not known yet: all are listed meanwhile.
    expect(idsOf(screening([own], { within: ['食品'] }))).toHaveLength(3)
  })
})

/** Five hours a day, from 09:00 in Taipei, on `n` days up to 2026-01-30. */
const hoursOf = (n: number, last = 30): Candle[] =>
  Array.from({ length: n }, (_, d) =>
    Array.from({ length: 5 }, (__, h) => ({
      time: Date.UTC(2026, 0, last - n + 1 + d, 1 + h) / 1000,
      open: 100,
      high: 101,
      low: 99,
      close: 100 + h,
      volume: 1,
    })),
  ).flat()
const read = (bars: Record<string, Candle[]>, at: number, exDates: Record<string, string[]> = {}) =>
  hourlyCharts(
    {
      bars: new Map(Object.entries(bars).map(([code, own]) => [instrumentId('tse', code), own])),
      at,
    },
    { day: '2026-01-29', adjustments: [], exDates: new Map(Object.entries(exDates)) },
  )

describe('hourlyCharts', () => {
  const EVENING = Date.UTC(2026, 0, 30, 12)

  it('leaves out who has not traded on the day most have, and who goes ex on it', () => {
    const bars = {
      1101: hoursOf(5),
      1102: hoursOf(5),
      1103: hoursOf(5, 29),
      1104: hoursOf(5),
    }
    expect([...read(bars, EVENING, { 'tse:1104': ['2026-01-30'] }).keys()]).toEqual([
      'tse:1101',
      'tse:1102',
    ])
  })

  it('goes by the hours that were over when they were asked for', () => {
    const bars = { 1101: hoursOf(5) }
    const lastOf = (at: number) => read(bars, at).get('tse:1101')!.bars.date.at(-1)
    expect(lastOf(EVENING)).toBe('2026-01-30 13:00')
    // A bar is labelled by when it closes.
    expect(lastOf(Date.UTC(2026, 0, 30, 4, 50))).toBe('2026-01-30 12:00')
  })
})
