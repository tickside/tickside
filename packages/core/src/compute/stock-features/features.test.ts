import { describe, expect, it } from 'vitest'

import type { StockInstitutionalDay } from '../../domain/chips'
import { datasetsOf, holds, latestDayOf, valueOn, type Condition } from './condition'
import { FEATURES, slotsOf } from './features'
import { findFeatures } from './find'
import {
  dailyHistory,
  holderSeries,
  institutionalSeries,
  isRescaled,
  marginSeries,
  priceSeries,
  revenueSeries,
  type DailyHistory,
  type StockHistory,
} from './history'
import { METRICS } from './metrics'

const dateOf = (n: number) =>
  new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

const daily = (closes: readonly number[], over: Partial<DailyHistory> = {}): DailyHistory => ({
  date: closes.map((_, i) => dateOf(i)),
  high: [...closes],
  low: [...closes],
  close: [...closes],
  volume: closes.map(() => 100),
  rescales: [],
  ...over,
})
const prices = (closes: readonly number[], over?: Partial<DailyHistory>): StockHistory => ({
  prices: priceSeries(daily(closes, over), null, { listed: true }),
})
const flow = (net: number) => ({ buy: 0, sell: 0, net })
const flows = (foreign: readonly number[], trust: readonly number[] = []): StockHistory => ({
  institutional: institutionalSeries(
    foreign.map((net, i): StockInstitutionalDay => ({
      date: dateOf(i),
      foreign: flow(net),
      trust: flow(trust[i] ?? 0),
      dealer: flow(0),
      total: flow(net),
      foreignHolding: null,
    })),
  ),
})
const lastOf = (history: StockHistory) =>
  (history.prices ?? history.institutional ?? history.holders ?? history.revenue)!.date.at(-1)!
const now = (condition: Condition, history: StockHistory) =>
  holds(condition, history, lastOf(history))
const close = (op: '>' | '<', than: number): Condition => ({ metric: 'close', op, than })

describe('conditions', () => {
  const history = prices([1, 2, 3, 4, 5])

  it('answers for any day, on what was known by then', () => {
    expect([0, 2, 4].map((n) => holds(close('>', 2), history, dateOf(n)))).toEqual([
      false,
      true,
      true,
    ])
    const high: Condition = { feature: 'new-high', slots: { days: 5 } }
    expect(holds(high, prices([5, 1, 1, 1, 6, 1]), dateOf(4))).toBe(true)
    expect(holds(high, prices([5, 1, 1, 1, 4, 9]), dateOf(4))).toBe(false)
  })

  it('counts days back, within and in a row', () => {
    expect(now({ before: 3, of: close('<', 3) }, history)).toBe(true)
    expect(now({ within: 3, of: close('<', 4) }, history)).toBe(true)
    expect(now({ within: 2, of: close('<', 4) }, history)).toBe(false)
    expect(now({ lasting: 3, of: close('>', 2) }, history)).toBe(true)
    expect(now({ lasting: 4, of: close('>', 2) }, history)).toBe(false)
  })

  it('tells not knowing from no, through every way of combining', () => {
    const unknown: Condition = { metric: 'ma', params: { days: 20 }, op: '>', than: 0 }
    const [yes, no] = [close('>', 1), close('<', 1)]
    expect(now(unknown, history)).toBeNull()
    expect(now({ not: unknown }, history)).toBeNull()
    expect(now({ all: [yes, unknown] }, history)).toBeNull()
    expect(now({ all: [unknown, no] }, history)).toBe(false)
    expect(now({ any: [no, unknown] }, history)).toBeNull()
    expect(now({ any: [unknown, yes] }, history)).toBe(true)
    // Six days are asked about and five are known.
    expect(now({ within: 6, of: no }, history)).toBeNull()
    expect(now({ lasting: 6, of: yes }, history)).toBe(false)
    expect(now({ lasting: 6, of: close('>', 0) }, history)).toBeNull()
  })

  it('does not know a dataset it was not given, nor an id from a newer version', () => {
    expect(now({ feature: 'foreign-buy-run' }, history)).toBeNull()
    expect(now({ feature: 'from-the-future' }, history)).toBeNull()
    expect(now({ metric: 'from-the-future', op: '>', than: 0 }, history)).toBeNull()
    expect(holds(close('>', 0), history, dateOf(9))).toBeNull()
  })

  it('names the datasets it needs, however deep', () => {
    const both: Condition = {
      any: [
        { not: { within: 3, of: { feature: 'foreign-buy-run' } } },
        { all: [{ metric: 'close', op: '>', than: { metric: 'ma' } }] },
      ],
    }
    expect([...datasetsOf(both)].toSorted()).toEqual(['institutional', 'prices'])
    // Chips a day behind the prices hold the common day back.
    const history2 = { ...prices([1, 2, 3]), ...flows([1, 1]) }
    expect(latestDayOf(both, history2)).toBe(dateOf(1))
    expect(latestDayOf(both, history)).toBeNull()
  })
})

describe('the registry', () => {
  const all = [...FEATURES.values()].map((feature) => ({ feature, slots: slotsOf(feature) }))
  /** Every metric and feature a condition names. */
  const idsIn = (condition: Condition): string[] => {
    if ('metric' in condition) {
      const { metric, than } = condition
      return typeof than === 'number' ? [metric] : [metric, than.metric]
    }
    if ('feature' in condition) return [condition.feature]
    if ('all' in condition) return condition.all.flatMap(idsIn)
    if ('any' in condition) return condition.any.flatMap(idsIn)
    return idsIn('not' in condition ? condition.not : condition.of)
  }

  it('refers only to what exists', () => {
    const ids = all.flatMap(({ feature, slots }) => idsIn(feature.when(slots)))
    expect(ids.filter((id) => !METRICS.has(id) && !FEATURES.has(id))).toEqual([])
    expect(new Set(FEATURES.keys()).size).toBe(all.length)
  })

  it('has usable defaults and a name for each', () => {
    const wrong = all.filter(
      ({ feature, slots }) =>
        /undefined|NaN/.test(feature.name(slots)) ||
        Object.values(feature.slots).some((s) => s.default < s.min || s.default > s.max),
    )
    expect(wrong.map(({ feature }) => feature.id)).toEqual([])
  })

  it('explains each with the data it was judged on, fetching no more', () => {
    const extra = all.flatMap(({ feature, slots }) => {
      const needed = datasetsOf({ feature: feature.id })
      return feature.facts(slots).filter(({ metric }) => !needed.has(METRICS.get(metric)!.data))
    })
    expect(extra).toEqual([])
  })

  it('uses a slot as filled in and the default of the others', () => {
    const run = flows([-5, 5, 6, 5, 7])
    expect(now({ feature: 'foreign-buy-run' }, run)).toBe(true)
    expect(now({ feature: 'foreign-buy-run', slots: { days: 5 } }, run)).toBe(false)
  })
})

const flat = (n: number, value = 100) => Array.from({ length: n }, () => value)

describe('price features', () => {
  it('crosses an average only after days on the other side, and only while it stays', () => {
    const below = [...flat(20, 110), ...flat(12, 100)]
    const cross: Condition = { feature: 'ma-cross-up' }
    const recent: Condition = { feature: 'ma-cross-up', slots: { within: 3 } }
    expect(now(cross, prices([...below, 120]))).toBe(true)
    expect(now(cross, prices([...below, 120, 121]))).toBe(false)
    expect(now(recent, prices([...below, 120, 121]))).toBe(true)
    expect(now(recent, prices([...below, 120, 90]))).toBe(false)
    expect(now(cross, prices([...below.slice(0, -3), 120, 100, 100, 120]))).toBe(false)
  })

  it('does not take an ex-dividend for a fall', () => {
    const closes = [...flat(70, 100), 90]
    const low: Condition = { feature: 'new-low' }
    expect(now(low, prices(closes))).toBe(true)
    const rescales = [{ date: dateOf(70), factor: 0.9 }]
    expect(now(low, prices(closes, { rescales }))).toBe(false)
    // Only once: the prices since then are already on the new scale.
    expect(now(low, prices([...closes, 85], { rescales }))).toBe(true)
  })

  it('does not compare volumes across a split', () => {
    const volume = [...flat(30, 100), 400]
    const surge: Condition = { feature: 'volume-surge' }
    expect(now(surge, prices(flat(31), { volume }))).toBe(true)
    const split = [{ date: dateOf(30), factor: 0.25 }]
    expect(now(surge, prices([...flat(30), 25], { volume, rescales: split }))).toBeNull()
  })

  it('has no year’s high without a year', () => {
    const high: Condition = { feature: 'new-high', slots: { days: 250 } }
    expect(now(high, prices([...flat(200), 101]))).toBeNull()
    expect(now(high, prices([...flat(239), 101]))).toBe(true)
  })
})

const quote = (price: number) => ({
  price,
  prevClose: 100,
  high: price + 1,
  low: price - 1,
  volume: 7,
  limitUp: 110,
  limitDown: 90,
})
const event = (date: string) => ({ code: '1', date, before: 100, reference: 95 })

describe('priceSeries', () => {
  const history = daily([100, 100, 100])
  const live = (price: number, day: string, over = {}) =>
    priceSeries(history, { quote: { ...quote(price), ...over }, day }, { listed: true })

  it('makes the quote the bar of its day, replacing or following the last', () => {
    expect(live(105, dateOf(3))).toMatchObject({
      close: [100, 100, 100, 105],
      high: [100, 100, 100, 106],
    })
    expect(live(105, dateOf(2))).toMatchObject({ close: [100, 100, 105], volume: [100, 100, 7] })
    expect(live(105, dateOf(1))).toBeNull()
  })

  it('has no answer on an ex-dividend day until its reference price is known', () => {
    const ex = { limitUp: 104.5, limitDown: 85.5 }
    expect(live(95, dateOf(3), ex)).toBeNull()
    const known = { ...history, rescales: [{ date: dateOf(3), factor: 0.95 }] }
    const series = priceSeries(
      known,
      { quote: { ...quote(95), ...ex }, day: dateOf(3) },
      { listed: true },
    )
    expect(series!.close).toEqual([95, 95, 95, 95])
  })

  it('keeps the adjustments the bars need, dated in the market’s time zone', () => {
    const bar = {
      time: Date.UTC(2026, 0, 1, 16) / 1000,
      open: 1,
      high: 1,
      low: 1,
      close: 1,
      volume: 1,
    }
    expect(
      dailyHistory([bar], [event('2026-01-05'), event('2026-01-02')], 'Asia/Taipei'),
    ).toMatchObject({ date: ['2026-01-02'], rescales: [{ date: '2026-01-05', factor: 0.95 }] })
  })
})

describe('chip features', () => {
  it('needs a run to amount to something', () => {
    const usual = [-500, 600, -400, 700, -500]
    const run: Condition = { feature: 'foreign-buy-run' }
    expect(now(run, flows([...usual, 500, 600, 700]))).toBe(true)
    expect(now(run, flows([...usual, 5, 6, 7]))).toBe(false)
    expect(valueOn({ metric: 'flow-run-lots' }, flows([...usual, 5, 6, 7]), dateOf(7))).toBe(18)
  })

  it('calls the first trading after none at all the largest', () => {
    const none = Array.from({ length: 60 }, () => 0)
    const record: Condition = { feature: 'trust-buy-record' }
    expect(now(record, flows([...none, 0], [...none, 3]))).toBe(true)
    expect(now(record, flows([...none, 0], [...none, 0]))).toBe(false)
    expect(now(record, flows([0, 0], [0, 3]))).toBeNull()
  })

  it('keeps the two groups apart', () => {
    const history = flows([5, 5, 5], [-5, -5, -5])
    expect(now({ feature: 'foreign-buy-run' }, history)).toBe(true)
    expect(now({ feature: 'trust-buy-run' }, history)).toBe(false)
    expect(now({ feature: 'trust-sell-run' }, history)).toBe(true)
  })
})

describe('slow datasets', () => {
  it('hold their last figure until the next one, and count in their own steps', () => {
    const week = (n: number, majorRatio: number | null) => ({
      date: dateOf(n * 7),
      majorHolders: null,
      majorRatio,
      foreignRatio: null,
      directorRatio: null,
    })
    const holders = holderSeries(
      [0.5, 0.51, null, 0.52, 0.53, 0.54].map((ratio, n) => week(n, ratio)).toReversed(),
    )
    const rising: Condition = { feature: 'holders-rising' }
    expect(holds(rising, { holders }, dateOf(38))).toBe(true)
    expect(holds(rising, { holders }, dateOf(34))).toBe(false)
  })

  it('does not let a past day know revenue announced later', () => {
    const months = Array.from({ length: 40 }, (_, i) => {
      const at = new Date(Date.UTC(2026, 10 - i, 1)).toISOString().slice(0, 7)
      return {
        month: at,
        revenue: i === 0 ? 200 : 100,
        ytd: null,
        mom: null,
        yoy: null,
        ytdYoy: null,
      }
    })
    const revenue = revenueSeries(months, '2026-12-05')
    const record: Condition = { feature: 'revenue-record' }
    expect(holds(record, { revenue }, '2026-12-05')).toBe(true)
    expect(holds(record, { revenue }, '2026-12-04')).toBe(false)
    expect(
      holds(record, { revenue: revenueSeries(months.slice(0, 30), '2026-12-05') }, '2026-12-05'),
    ).toBeNull()
  })
})

const rescaledWith = (
  prevClose: number,
  limitUp: number | null,
  limitDown: number | null,
  price = prevClose,
) => isRescaled({ price, prevClose, limitUp, limitDown, high: null, low: null, volume: null })

describe('isRescaled', () => {
  // Quotes of 2026-12-22.
  it('sees an ex-dividend in the lower limit', () => {
    expect(rescaledWith(62.4, 68.6, 54.9)).toBe(true) // 1727
    expect(rescaledWith(28, 30.8, 24.05)).toBe(true) // 4562
    expect(rescaledWith(119.5, 131, 106)).toBe(true) // 6924
    // A dividend of a tenth: the limits then look like neither 10% nor 20%.
    expect(rescaledWith(100, 110, 81)).toBe(true)
  })
  it('sees trading resumed after a capital reduction, at a higher reference price', () => {
    expect(rescaledWith(26.75, 37.05, 30.35)).toBe(true) // 6141, reference 33.69
    expect(rescaledWith(6.6, 26.2, 21.5)).toBe(true) // 2380, reference 23.86
  })
  it('does not take rounding, or a leveraged ETF’s wider limits, for one', () => {
    expect(rescaledWith(2195, 2410, 1980)).toBe(false) // 2330
    expect(rescaledWith(23.95, 26.3, 21.6)).toBe(false) // 1101
    expect(rescaledWith(45.92, 50.5, 41.33)).toBe(false) // 0056
    expect(rescaledWith(25.51, 30.61, 20.41)).toBe(false) // 00631L
    expect(rescaledWith(8.22, 9.86, 6.58)).toBe(false) // 00685L
    expect(rescaledWith(1.01, 1.11, 0.91)).toBe(false)
  })
  it('without limits, takes only a move no market makes for one', () => {
    expect(rescaledWith(100, null, null, 19.61)).toBe(true) // a split like 00662's
    expect(rescaledWith(100, null, null, 80)).toBe(false)
  })
})

const wobble = Array.from({ length: 300 }, (_, i) => 100 + (i % 2))
const surges = (last: number) =>
  now({ feature: 'volume-surge' }, prices(flat(31), { volume: [...flat(30, 100), last] }))

describe('the size of a day', () => {
  it('is measured against the security’s own usual one', () => {
    const fall: Condition = { feature: 'big-fall' }
    expect(now(fall, prices([...wobble, 97]))).toBe(true)
    expect(now(fall, prices([...wobble, 99]))).toBe(false)
    expect(now({ feature: 'big-rise' }, prices([...wobble, 97]))).toBe(false)
    expect(now(fall, prices([...wobble.slice(-60), 97]))).toBeNull()
  })

  it('counts volume from 2.5 times the average of the twenty days before', () => {
    expect([249, 250].map(surges)).toEqual([false, true])
  })

  it('keeps the bar’s extremes the quote’s session does not have', () => {
    // A future's day-session quote (high 101) after a night that reached 102.
    const night = daily([...wobble, 101], { high: [...wobble, 102] })
    const session = {
      price: 101,
      prevClose: 101,
      high: 101,
      low: 101,
      volume: 1,
      limitUp: null,
      limitDown: null,
    }
    const series = priceSeries(night, { quote: session, day: dateOf(300) }, { listed: false })!
    expect(Array.from(series.high).at(-1)).toBe(102)
    // Its volume is not in the unit of its bars.
    expect(Array.from(series.volume).at(-1)).toBeNull()
  })
})

const margin = (balances: readonly number[]): StockHistory => ({
  margin: marginSeries(
    balances.map((balance, i) => ({
      date: dateOf(i),
      margin: { buy: 0, sell: 0, repay: 0, balance, limit: 0 },
      short: { buy: 0, sell: 0, repay: 0, balance: 0, limit: 0 },
      offset: 0,
      lending: { sell: 0, repay: 0, balance: 0 },
    })),
  ),
})

describe('margin', () => {
  const steady = Array.from({ length: 65 }, (_, i) => 1000 + (i % 2) * 10)
  const drop = { feature: 'margin-drop', quiet: 1 }
  const ids = (balances: readonly number[]) =>
    findFeatures(margin(balances), [drop]).map(({ id }) => id)

  it('is news on the day the change becomes the largest, not as it grows', () => {
    expect(ids([...steady, 900])).toEqual(['margin-drop'])
    expect(ids([...steady, 900, 800])).toEqual([])
    expect(ids([...steady, 1000])).toEqual([])
    expect(findFeatures(margin([...steady, 900, 800]), [{ feature: 'margin-drop' }])).toHaveLength(
      1,
    )
  })

  it('is not called the largest with less history', () => {
    expect(ids([...steady.slice(2), 900])).toEqual([])
  })
})

const highOf = (days: number, quiet?: number) => ({
  feature: 'new-high',
  slots: { days },
  once: 'high',
  quiet,
})
const highs = (closes: number[], quiet?: number) =>
  findFeatures(prices(closes), [highOf(250, quiet), highOf(60, quiet)]).map(({ name }) => name)

describe('findFeatures', () => {
  it('tells a turn with the run it ended, and only after a day of some size', () => {
    const turn = [{ feature: 'foreign-sell-turn' }]
    expect(findFeatures(flows([-9, 5, 6, 4, 7, 5, -6]), turn)).toMatchObject([
      {
        name: '外資轉賣',
        side: 'down',
        date: dateOf(6),
        isNew: true,
        facts: [{ value: -6 }, { value: 5 }],
      },
    ])
    expect(findFeatures(flows([-9, -2, 6, 4, 7, 5, -6]), turn)).toEqual([])
    expect(findFeatures(flows([-9, 500, 600, 400, 700, 500, -6]), turn)).toEqual([])
    expect(findFeatures(flows([5, 6, 4, 7, 5, 0]), turn)).toEqual([])
  })

  it('keeps the order wanted, says one of a kind once, and leaves out what is not news', () => {
    expect(highs([...wobble, 102], 20)).toEqual(['創一年新高'])
    expect(highs([...wobble, 102, 103], 20)).toEqual([])
    expect(highs([...wobble, 102, 103])).toEqual(['創一年新高'])
    // Too little history for a year.
    expect(highs([...wobble.slice(-100), 102], 20)).toEqual(['創 60 日新高'])
  })

  it('tells what began today from what still holds', () => {
    const run = [{ feature: 'foreign-buy-run' }]
    const isNew = (...nets: number[]) => findFeatures(flows(nets), run)[0]?.isNew
    expect(isNew(-5, 5, 5, 5)).toBe(true)
    expect(isNew(-5, 5, 5, 5, 5)).toBe(false)
  })
})

const lots = (volume: number[]) => prices(flat(volume.length), { volume })

describe('what the whole market’s days add', () => {
  it('takes the average of the days asked about, the last included', () => {
    const busy: Condition = { feature: 'average-volume' }
    expect(now(busy, lots([9000, 400, 500, 600, 500, 500]))).toBe(true)
    expect(now(busy, lots([9000, 400, 500, 600, 500, 499]))).toBe(false)
    expect(now(busy, lots([9000, 9000, 9000, 9000]))).toBeNull()
  })

  it('finds a candlestick on the day, or within the days before it', () => {
    const red = { open: [100, 100, 100], close: [100, 104, 104.1] }
    const own = prices(red.close, {})
    const history: StockHistory = {
      prices: {
        ...own.prices!,
        open: red.open.with(2, 104),
        high: [101, 104, 105],
        low: [99, 100, 103],
      },
    }
    expect(now({ feature: 'candle-long-up' }, history)).toBe(false)
    expect(now({ feature: 'candle-long-up', slots: { within: 2 } }, history)).toBe(true)
    // What is stored for single stocks has no opening prices.
    expect(now({ feature: 'candle-long-up' }, own)).toBeNull()
  })
})
