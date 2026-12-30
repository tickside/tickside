import { describe, expect, it } from 'vitest'

import { CANDLE_BY_ID } from '@tickside/core/compute/patterns/candlesticks'
import { FEATURES } from '@tickside/core/compute/stock-features/features'

import {
  candleOf,
  catalogue,
  conditionText,
  fieldsOf,
  isSame,
  restore,
  withSlot,
  type ScreenCondition,
} from './screen-conditions'

const entries = () => catalogue().flatMap((section) => section.entries)
const entry = (feature: string, slots: Record<string, number> = {}): ScreenCondition =>
  restore([{ feature, slots }])[0]!

const side = (one: ScreenCondition | null | undefined) =>
  one ? FEATURES.get(one.feature)!.side : 'none'

describe('catalogue', () => {
  it('offers every feature closes and what is told of companies can judge, and no other', () => {
    const offered = new Set(entries().map(({ feature }) => feature))
    expect(offered).toContain('ma-cross-up')
    expect(offered).toContain('volume-surge')
    for (const id of ['brokers-buying', 'holders-rising', 'revenue-record', 'stronger-than-market'])
      expect(offered).not.toContain(id)
    // Core's 45 of prices, two of volume, 17 candlesticks, 22 of trading by institutions, 23 of
    // margin and day trades and 26 of companies: one it adds shows up by itself.
    expect(offered.size).toBe(135)
    // Every one has its place: 其他 is only for what is newer than this list.
    expect(catalogue().map(({ title }) => title)).not.toContain('其他')
  })

  it('has opposites on one line, the rising one first', () => {
    const lines = catalogue().flatMap(({ groups }) =>
      groups.flatMap((group) =>
        group.flatMap((one, i) => (i % 2 === 0 ? [[one, group[i + 1] ?? null]] : [])),
      ),
    )
    const opposed = lines.filter(
      ([a, b]) => side(a) !== 'none' && side(b) !== 'none' && side(a) !== side(b),
    )
    expect(opposed.length).toBeGreaterThan(30)
    for (const [a] of opposed) expect([a!.feature, side(a)]).toEqual([a!.feature, 'up'])
    // One put in between would have every pair after it come apart.
    const pairs = lines.flatMap(([a, b]) => {
      const other = a?.feature.replace(/up$/, 'down').replace(/buy/, 'sell')
      return a && other !== a.feature ? [{ left: a.feature, right: b?.feature, other }] : []
    })
    expect(pairs.length).toBeGreaterThan(20)
    expect(pairs.filter(({ right, other }) => right !== other)).toEqual([])
  })

  it('names each entry apart and says what it takes, without a missing number', () => {
    const texts = entries().map(conditionText)
    expect(new Set(texts.map(({ name }) => name)).size).toBe(texts.length)
    for (const { detail } of texts) expect(detail).not.toMatch(/undefined|NaN|^$/)
  })
})

describe('conditionText', () => {
  it('shows the numbers as changed', () => {
    const surge = withSlot(entry('volume-surge'), 'times', '4')
    expect(conditionText(surge)).toEqual({
      name: '爆量',
      detail: '成交量是前 20 天均量的 4 倍以上',
    })
    expect(conditionText(entry('ma-cross-up', { days: 60, held: 20, within: 3 }))).toEqual({
      name: '站上季線',
      detail: '最近 3 天內站上 60 日均線，之前 20 天都在均線下',
    })
  })
})

it('has words around every number a condition takes', () => {
  for (const one of entries()) {
    const fields = fieldsOf(one)
    expect(new Set(fields.map(({ key }) => key))).toEqual(new Set(Object.keys(one.slots)))
    for (const { before, after } of fields) expect(before + after).not.toBe('')
    // What it mostly goes by comes first.
    expect(fields[0]?.more ?? false).toBe(false)
  }
})

const said = (feature: string) =>
  fieldsOf(entry(feature))
    .map(({ before, value, after }) => `${before}${value}${after}`)
    .join('')
it('says since when only if it may be some days ago', () => {
  const golden = entry('macd-golden')
  expect(conditionText(golden).detail).toBe('DIF 往上穿過 MACD（12、26、9 日）')
  expect(conditionText(withSlot(golden, 'within', '5')).detail).toMatch(/^近 5 天內，DIF/)
  expect(conditionText(entry('near-high')).detail).toBe('離近一年最高價 5% 以內')
  expect(conditionText(withSlot(entry('ma-tangle'), 'ratio', '1.5')).detail).toBe(
    '5、20、60 日均線相差 1.5% 以內，至少 5 天',
  )
})
it('says which way in the words, as the name alone is above them', () => {
  expect(said('ma-cross-down')).toBe('跌破20日均線，最近1天內發生跌破前至少10天都在均線上')
  expect(said('ma-cross-up')).toBe('站上20日均線，最近1天內發生站上前至少10天都在均線下')
  expect(said('below-ma')).toBe('收盤在20日均線之下')
  // No two conditions read alike, or one would be picked for the other.
  const all = [...new Set(entries().map(({ feature }) => feature))]
    .filter((feature) => !candleOf(feature) && Object.keys(entry(feature).slots).length > 0)
    .map(said)
  expect(new Set(all).size).toBe(all.length)
})

describe('what is told of companies', () => {
  it('is typed in 億 and percent, and judged in NT$ and ratios', () => {
    const small = entry('cap-small')
    expect(fieldsOf(small)[0]).toMatchObject({ value: 50, before: '市值', after: '億元以下' })
    expect(withSlot(small, 'value', '12.5').slots).toEqual({ value: 12.5e8 })
    expect(conditionText(withSlot(small, 'value', '3000')).detail).toBe('市值 3,000 億元以下')
    expect(withSlot(entry('eps-growth'), 'value', '35').slots).toEqual({ value: 0.35 })
    expect(conditionText(entry('eps-growth')).detail).toBe('近四季 EPS 成長 20% 以上')
    expect(conditionText(entry('pe-between')).detail).toBe('本益比 0 到 15 倍')
  })
  it('keeps the ends of a range in order', () => {
    expect(withSlot(entry('pe-between'), 'from', '30').slots).toEqual({ from: 30, to: 30 })
  })
})

describe('who bought', () => {
  it('reads as one would say it, and tells of a size only where one is asked for', () => {
    const run = entry('trust-buy-run', { days: 3, times: 0 })
    expect(conditionText(run).detail).toBe('投信連續 3 天以上買超')
    expect(conditionText(withSlot(run, 'times', '2')).detail).toBe(
      '投信連續 3 天以上買超，平均每天是平常的 2 倍以上',
    )
    expect(conditionText(entry('foreign-sell-share')).detail).toBe(
      '外資近 5 天合計賣超，占成交量 20% 以上',
    )
    // 1% more of 30% could be 30.3%.
    expect(fieldsOf(entry('foreign-holding-rising'))[1]!.unit).toBe('個百分點')
  })
})

const detail = (feature: string, slots = {}) => conditionText(entry(feature, slots)).detail

describe('margin and day trades', () => {
  it('say what is compared, and a size only where one is asked for', () => {
    expect(detail('margin-up')).toBe('近 5 天融資增加 10% 以上')
    // Offered with a size, as one lot more of ten is a tenth.
    const offered = ['margin-up', 'margin-down', 'margin-surge', 'margin-drop'].map(
      (id) => entries().find(({ feature }) => feature === id)!.slots['lots'],
    )
    expect(offered).toEqual([100, 100, 100, 100])
    expect(detail('short-down', { days: 10 })).toBe('近 10 天融券減少 10% 以上，至少 100 張')
    expect(detail('short-surge')).toBe('近 5 天融券增加，增減是 60 天來最大，至少 100 張')
    expect(detail('margin-falling')).toBe('融資連續 3 天以上減少')
    expect(detail('short-to-margin-high')).toBe('融券餘額是融資餘額的 30% 以上')
    expect(detail('day-trade-high')).toBe('當天當沖占成交量 50% 以上')
    expect(detail('day-trade-low', { days: 5 })).toBe('近 5 天合計當沖占成交量 10% 以下')
    expect(detail('day-trade-lots')).toBe('當天當沖 1,000 張以上')
    expect(detail('day-trade-lots', { days: 5 })).toBe('近 5 天平均每天當沖 1,000 張以上')
  })
})

describe('candlesticks', () => {
  it('say what the pattern takes, and how recent it may be', () => {
    const today = entry('candle-doji')
    expect(candleOf(today.feature)).toBe('doji')
    expect(conditionText(today).detail).toBe(CANDLE_BY_ID.get('doji')!.detail)
    expect(conditionText(withSlot(today, 'within', '3')).detail).toMatch(/^近 3 天出現過：/)
    expect(candleOf('volume-surge')).toBeNull()
  })
})

describe('restore', () => {
  it('leaves out what it does not know or cannot judge, and keeps the rest', () => {
    const kept = restore([
      { feature: 'from-a-newer-version', slots: {} },
      { feature: 'holders-rising', slots: { weeks: 5 } },
      { feature: 'new-high', slots: { days: 120 } },
    ])
    expect(kept).toEqual([{ feature: 'new-high', slots: { days: 120 } }])
    expect(restore(null)).toEqual([])
  })

  it('keeps which are only a bonus, whatever is typed into them', () => {
    const kept = restore([{ feature: 'volume-surge', slots: { times: 3, days: 20 }, bonus: true }])
    expect(kept[0]!.bonus).toBe(true)
    expect(withSlot(kept[0]!, 'times', '4')).toMatchObject({ slots: { times: 4 }, bonus: true })
    expect(entry('volume-surge')).not.toHaveProperty('bonus')
  })

  it('leaves every candlestick the days it was given', () => {
    const kept = [
      { feature: 'candle-long-up', slots: { within: 1 } },
      { feature: 'candle-doji', slots: { within: 5 } },
    ]
    expect(restore(kept)).toEqual(kept)
  })

  it('brings numbers within bounds, fills in missing ones and drops unknown ones', () => {
    expect(
      restore([
        { feature: 'above-ma', slots: { days: 9999 } },
        { feature: 'volume-surge', slots: { times: -3, days: 20.4, extra: 1 } },
        { feature: 'rising-days', slots: {} },
      ]),
    ).toEqual([
      { feature: 'above-ma', slots: { days: 240 } },
      { feature: 'volume-surge', slots: { times: 1, days: 20 } },
      { feature: 'rising-days', slots: { days: 3 } },
    ])
  })
})

describe('withSlot', () => {
  const above = entry('above-ma')
  it('keeps what is typed within the bounds, whole where it counts days', () => {
    expect(withSlot(above, 'days', '60').slots.days).toBe(60)
    expect(withSlot(above, 'days', '1').slots.days).toBe(5)
    expect(withSlot(above, 'days', '1000').slots.days).toBe(240)
    expect(withSlot(above, 'days', '33.6').slots.days).toBe(34)
    expect(withSlot(entry('volume-surge'), 'times', '1.75').slots.times).toBe(1.75)
  })

  it('takes either end of a range as typed, and the other along where it is passed', () => {
    const dear = withSlot(entry('price-between'), 'from', '200')
    expect(dear.slots).toEqual({ from: 200, to: 200 })
    expect(withSlot(dear, 'to', '500').slots).toEqual({ from: 200, to: 500 })
    expect(withSlot(entry('price-between'), 'to', '5').slots).toEqual({ from: 5, to: 5 })
    expect(entry('price-between', { from: 5, to: 5.5 }).slots).toEqual({ from: 5, to: 5.5 })
  })

  it('keeps a short line and a long one apart', () => {
    expect(withSlot(entry('macd-golden'), 'slow', '10').slots.slow).toBe(13)
    // Neither way round is a condition any stock can meet.
    expect(entry('price-between', { from: 50, to: 20 }).slots).toEqual({ from: 10, to: 100 })
  })

  it('takes a number below nothing where the index has them', () => {
    const low = entry('cci-low')
    expect(fieldsOf(low)[1]).toMatchObject({ value: -100, min: -500 })
    expect(withSlot(low, 'value', '-150').slots.value).toBe(-150)
  })

  it('changes nothing for a cleared field', () => {
    expect(withSlot(above, 'days', ' ')).toBe(above)
  })
})

it('types a ratio in percent and keeps it as a ratio', () => {
  const margin = { feature: 'margin-up', slots: { days: 5, ratio: 0.1 } }
  expect(fieldsOf(margin)[1]).toMatchObject({ value: 10, unit: '%', min: 1, max: 100 })
  expect(withSlot(margin, 'ratio', '25').slots.ratio).toBe(0.25)
})

it('goes by the name: other numbers under the same one are the same condition', () => {
  expect(isSame(entry('volume-surge'), entry('volume-surge', { times: 4 }))).toBe(true)
  expect(isSame(entry('above-ma'), entry('above-ma', { days: 60 }))).toBe(false)
})

describe('averages that go by length', () => {
  it('stay in order, whatever is typed', () => {
    const bullish = entry('ma-bullish')
    const wide = withSlot(bullish, 'short', '20')
    expect(wide.slots.short).toBe(19)
    expect(withSlot(wide, 'middle', '10').slots.middle).toBe(20)
    expect(fieldsOf(wide)[1]).toMatchObject({ min: 20, max: 59 })
  })

  it('start over when they were stored out of order', () => {
    expect(entry('ma-bullish', { short: 20, middle: 10, long: 60 }).slots).toEqual({
      short: 5,
      middle: 20,
      long: 60,
    })
  })
})
