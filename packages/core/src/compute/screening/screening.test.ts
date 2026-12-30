import { describe, expect, it } from 'vitest'

import type { Candle } from '../../domain/candle'
import { instrumentId, type InstrumentId } from '../../domain/instrument'
import type { ListingVenue, MarketDay, PriceAdjustment } from '../../domain/market-day'
import { chartOf } from '../patterns/patterns'
import { follow } from '../patterns/fixtures'
import type { Drawing } from '../patterns/outline'
import { finderOf, type Shape } from '../patterns/search'
import type { StagedMatch } from '../patterns/stage'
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
const marketOf = (
  venue: ListingVenue,
  closes: Record<string, number[]>,
  adjustments: PriceAdjustment[] = [],
) => {
  const codes = Object.keys(closes)
  const days = Array.from({ length: LENGTH }, (_, n): MarketDay => {
    const own = Float64Array.from(codes, (code) => closes[code]![n]!)
    const rest = { open: own, high: own, low: own, close: own }
    // The code itself for a turnover, so that each has its own.
    const turnover = Float64Array.from(codes, Number)
    return { venue, date: dateOf(n), codes, ...rest, volume: own, turnover }
  })
  const histories = [...marketHistories(days, adjustments)]
  return {
    days,
    stocks: new Map(histories.map(([code, daily]) => [code, pricesOf(daily)])),
    adjustments,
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

  it('takes the limits of a day new shares are sold from the higher price', () => {
    // Up 10% on the reference, but not on the price with the dividends alone taken off.
    const sold = { code: '1101', date: LAST, before: 100, reference: 90, dividendsOnly: 100 }
    const { dividendsOnly: _, ...plain } = sold
    const limitOf = (one: PriceAdjustment) =>
      judge('tse', marketOf('tse', { 1101: ending(99) }, [one]), {
        day: LAST,
        conditions: [],
        isTold: always,
      }).traded.get('tse:1101')?.limit
    expect([limitOf(plain), limitOf(sold)]).toEqual(['limit-up', null])
  })

  it('tells none meeting it from none to be told', () => {
    const { stocks } = marketOf('tse', closes)
    const count = (condition: Condition, isTold = always) =>
      countAlone(stocks, { day: LAST, condition, isTold })
    expect(count({ feature: 'new-high', slots: { days: 20 } })).toBe(2)
    expect(count({ feature: 'gain', slots: { days: 1, ratio: 5 } })).toBe(0)
    expect(count({ feature: 'cap-large' })).toBeUndefined()
    expect(count(ABOVE, () => false)).toBeUndefined()
  })

  it('reads what a company is worth at the close of the day judged', () => {
    const { stocks } = marketOf('tse', { 1101: ending(200), 1102: ending(200) })
    const sizes = new Map([[instrumentId('tse', '1101'), { shares: 1e8, capital: 1e9 }]])
    const known = informed('tse', stocks, LAST, [COMPANY_READERS.size(sizes)])
    expect(known.get('1101')!.size!.marketCap[0]).toBe(200 * 1e8)
    expect(known.get('1102')!.size).toBeUndefined()
    const month = {
      id: instrumentId('tse', '1101'),
      name: '',
      industry: '',
      month: '2026-06',
      revenue: null,
      mom: null,
      yoy: null,
      ytd: 5e9,
      ytdYoy: null,
    }
    const months = new Map([[month.id, month]])
    const worth = informed('tse', stocks, LAST, [COMPANY_READERS.worth({ sizes, months })])
    // NT$20 billion for sales of ten a year.
    expect(worth.get('1101')!.worth!.priceToSales[0]).toBe(2)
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

/** As if found so alike, and so far along. */
const matching = (found: Record<string, number>, past = 0) =>
  new Map(
    Object.entries(found).map(([code, score]): [InstrumentId, StagedMatch] => {
      const stage = { way: 'up', price: 100, line: [], gap: 0.01, past } as const
      return [instrumentId('tse', code), { score, from: 0, lines: [], stage }]
    }),
  )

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

  const own = judged('tse', listed, [])
  const FOOD = {
    within: ['食品'],
    industries: new Map<InstrumentId, string>([
      ['tse:1101', '水泥'],
      ['tse:1102', '食品'],
      ['tse:1103', '食品'],
    ]),
  }

  it('puts what is more alike first, however little it is traded', () => {
    const matches = matching({ 1101: 0.9, 1102: 0.8, 1103: 0.85 })
    expect(idsOf(screening([{ judged: own }], { shape: LINE, matches }))).toEqual([
      'tse:1101',
      'tse:1103',
      'tse:1102',
    ])
  })

  it('takes the ten nearest of all, and of the industries picked', () => {
    const codes = Array.from({ length: 12 }, (_, i) => String(1101 + i))
    const many = judged('tse', Object.fromEntries(codes.map((code) => [code, ending(110)])), [])
    // The two least traded by far the most like it, though none is said to be alike.
    const charts = chartsOf(
      Object.fromEntries(codes.map((code, i) => [code, i < 2 ? VALLEY : DIP])),
    )
    const none = { shape: LINE, matches: matching({}) }
    const found = idsOf(screening([{ judged: many, charts }], none))
    expect(found).toHaveLength(10)
    expect(found.slice(0, 2).toSorted()).toEqual(['tse:1101', 'tse:1102'])
    const three = chartsOf({ 1101: VALLEY, 1102: DIP, 1103: DIP })
    const picked = screening([{ judged: own, charts: three }], { ...none, ...FOOD })
    expect(idsOf(picked).toSorted()).toEqual(['tse:1102', 'tse:1103'])
  })

  it('lists one stage and counts them all, of the industries picked', () => {
    const matches = new Map([...matching({ 1101: 0.9, 1102: 0.9 }), ...matching({ 1103: 0.9 }, 2)])
    const asked = { shape: LINE, matches, stage: 'near-up' } as const
    const all = screening([{ judged: own }], asked)
    expect(idsOf(all).toSorted()).toEqual(['tse:1101', 'tse:1102'])
    expect(all.stages).toMatchObject({ 'near-up': 2, 'past-up': 1 })
    const food = screening([{ judged: own }], { ...asked, ...FOOD })
    expect(idsOf(food)).toEqual(['tse:1102'])
    expect(food.stages).toMatchObject({ 'near-up': 1, 'past-up': 1 })
  })

  it('counts without a condition only what is in the shape', () => {
    const two = judged('tse', listed, [ABOVE, ROSE])
    const without = (found: Record<string, number>) =>
      screening([{ judged: two }], { conditions: 2, shape: LINE, matches: matching(found) }).without
    expect([without({ 1101: 0.9, 1102: 0.9 }), without({ 1101: 0.9 })]).toEqual([
      [0, 1],
      [0, 0],
    ])
  })

  it('cannot tell of those without a chart, but does not ask it of where a line was taken from', () => {
    const charts = chartsOf({ 1102: VALLEY })
    const unknown = (more: Partial<Parameters<typeof screeningOf>[1]>) =>
      screening([{ judged: own, charts }], { shape: LINE, ...more }).unknown
    expect([unknown({}), unknown({ except: 'tse:1101' }), unknown(FOOD)]).toEqual([2, 1, 1])
  })

  it('keeps to the industries picked, and counts them all', () => {
    const industries = new Map<InstrumentId, string>([
      ['tse:1101', '水泥'],
      ['tse:1102', '水泥'],
      ['tse:1103', '食品'],
    ])
    const part = { judged: own }
    const found = screening([part], { within: ['食品'], industries })
    expect(idsOf(found)).toEqual(['tse:1103'])
    expect(found.industries).toEqual([
      { name: '水泥', count: 2 },
      { name: '食品', count: 1 },
    ])
    // Not known yet: all are listed meanwhile.
    expect(idsOf(screening([part], { within: ['食品'] }))).toHaveLength(3)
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
    // One announced for a day still to come is no matter yet.
    const exDates = { 'tse:1104': ['2026-01-30'], 'tse:1102': ['2026-02-02'] }
    expect([...read(bars, EVENING, exDates).keys()]).toEqual(['tse:1101', 'tse:1102'])
  })

  it('goes by the hours that were over when they were asked for', () => {
    const bars = { 1101: hoursOf(5) }
    const lastOf = (at: number) => read(bars, at).get('tse:1101')!.bars.date.at(-1)
    expect(lastOf(EVENING)).toBe('2026-01-30 13:00')
    // A bar is labelled by when it closes.
    expect(lastOf(Date.UTC(2026, 0, 30, 4, 50))).toBe('2026-01-30 12:00')
  })
})
