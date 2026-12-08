import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import {
  buildCondition,
  describeCondition,
  describeValue,
  TEMPLATES,
  templateOf,
  templatesFor,
  toInputValue,
  type ConditionFormat,
} from './alert-templates'

const format: ConditionFormat = {
  price: (v) => v.toLocaleString('en-US'),
  percent: (r) => `${Number((Math.abs(r) * 100).toFixed(2))}%`,
  volume: (v) => `${v.toLocaleString('en-US')} 張`,
}
const byId = (id: string) => TEMPLATES.find((t) => t.id === id)!

describe('templates', () => {
  it('map back from the stored condition, one template per metric and operator', () => {
    const keys = TEMPLATES.map((t) => `${t.metric}|${t.op}`)
    expect(new Set(keys).size).toBe(keys.length)
    for (const t of TEMPLATES) {
      expect(templateOf(buildCondition(t, 3, t.param?.default))?.id).toBe(t.id)
    }
  })

  it('store what the user typed in the metric unit, with the sign the template implies', () => {
    const drop = buildCondition(byId('change-down'), 3)
    expect(drop).toEqual({ metric: 'change', op: 'lte', value: -0.03 })
    expect(toInputValue(byId('change-down'), drop.value)).toBe(3)
    expect(buildCondition(byId('price-above'), 2300)).toEqual({
      metric: 'price',
      op: 'gte',
      value: 2300,
    })
    expect(buildCondition(byId('plunge'), 1.5, 3)).toEqual({
      metric: 'move',
      op: 'lte',
      value: -0.015,
      params: { minutes: 3 },
    })
    expect(buildCondition(byId('limit-up'), null)).toEqual({ metric: 'at-limit-up', op: 'true' })
  })

  it('offer only what applies to every picked instrument', () => {
    const forIndex = templatesFor(['tse:t00']).map((t) => t.id)
    expect(forIndex).toContain('change-up')
    expect(forIndex).not.toContain('limit-up')
    expect(forIndex).not.toContain('volume')
    expect(templatesFor(['tse:2330', 'tse:t00']).map((t) => t.id)).not.toContain('limit-up')
    expect(templatesFor(['tse:2330']).map((t) => t.id)).toContain('limit-up-thin')
  })
})

describe('describeCondition', () => {
  it('reads naturally', () => {
    expect(describeCondition({ metric: 'price', op: 'gte', value: 2300 }, format)).toBe(
      '價格 ≥ 2,300',
    )
    expect(describeCondition({ metric: 'change', op: 'lte', value: -0.03 }, format)).toBe(
      '跌幅 ≥ 3%',
    )
    expect(
      describeCondition({ metric: 'move', op: 'gte', value: 0.01, params: { minutes: 5 } }, format),
    ).toBe('5 分鐘內急漲 ≥ 1%')
    expect(describeCondition({ metric: 'limit-up-opened', op: 'true' }, format)).toBe('漲停打開')
    expect(describeCondition({ metric: 'volume', op: 'gte', value: 5000 }, format)).toBe(
      '成交量 ≥ 5,000 張',
    )
  })

  it('shows values the price line does not already cover', () => {
    const move = { metric: 'move', op: 'lte', value: -0.01, params: { minutes: 3 } } as const
    expect(describeValue(move, -0.0123, format)).toBe('3 分鐘 −1.23%')
    expect(describeValue({ metric: 'volume', op: 'gte', value: 1 }, 12345, format)).toBe(
      '量 12,345 張',
    )
    expect(describeValue({ metric: 'price', op: 'gte', value: 1 }, 101, format)).toBeNull()
    expect(describeValue({ metric: 'new-high', op: 'true' }, true, format)).toBeNull()
  })
})

const say = (id: string, input: number | null, param?: number) =>
  describeCondition(buildCondition(byId(id), input, param), format)
const offeredFor = (list: InstrumentId[]) => templatesFor(list).map((t) => t.id)

describe('K-line templates', () => {
  it('put the chosen period into the sentence', () => {
    expect(say('ma-above', 0, 60)).toBe('高於 60 日均線 ≥ 0%')
    expect(say('ma-below', 2, 20)).toBe('低於 20 日均線 ≥ 2%')
    expect(say('range-high', null, 250)).toBe('創 52 週新高')
    expect(say('range-low', null, 60)).toBe('創 60 日新低')
    expect(say('rsi-high', 80, 6)).toBe('RSI(6) ≥ 80')
    expect(say('up-streak', 3)).toBe('連漲 ≥ 3 天')
    expect(say('volume-ratio', 2.5)).toBe('量比 ≥ 2.5 倍')
    // The minutes of the intraday templates still read as before.
    expect(say('surge', 1, 5)).toBe('5 分鐘內急漲 ≥ 1%')
  })

  it('store plain numbers as typed', () => {
    expect(buildCondition(byId('rsi-low'), 30, 14)).toEqual({
      metric: 'rsi',
      op: 'lte',
      value: 30,
      params: { period: 14 },
    })
    expect(toInputValue(byId('volume-ratio'), 2)).toBe(2)
  })

  it('describe the value that fired', () => {
    const ma = buildCondition(byId('ma-above'), 0, 20)
    expect(describeValue(ma, 0.0312, format)).toBe('距 20 日均線 +3.12%')
    expect(describeValue(buildCondition(byId('rsi-high'), 70, 14), 72.345, format)).toBe('RSI 72.3')
  })

  it('offer the volume ratio only for Taiwan stocks', () => {
    expect(offeredFor(['tse:2330'])).toContain('volume-ratio')
    expect(offeredFor(['fut:WTX&'])).not.toContain('volume-ratio')
    expect(offeredFor(['tse:t00'])).not.toContain('volume-ratio')
    expect(offeredFor(['us:AAPL'])).toContain('ma-above')
  })
})

describe('chip templates', () => {
  it('store selling as negative and say it as the label asks', () => {
    expect(buildCondition(byId('foreign-sell'), 1000)).toEqual({
      metric: 'foreign-net',
      op: 'lte',
      value: -1000,
    })
    expect(say('foreign-sell', 1000)).toBe('外資賣超 ≥ 1,000 張')
    expect(say('trust-sell-streak', 3)).toBe('投信連賣 ≥ 3 天')
    expect(say('margin-down', 500)).toBe('融資減少 ≥ 500 張')
    expect(toInputValue(byId('foreign-sell-streak'), -5)).toBe(5)
  })

  it('describe the value that fired by its direction', () => {
    const streak = buildCondition(byId('foreign-buy-streak'), 3)
    expect(describeValue(streak, 4, format)).toBe('外資連買 4 天')
    expect(describeValue(buildCondition(byId('trust-sell'), 100), -250, format)).toBe(
      '投信賣超 250 張',
    )
  })

  it('are offered for Taiwan stocks only', () => {
    expect(offeredFor(['tse:2330'])).toContain('foreign-buy')
    expect(offeredFor(['fut:WTX&'])).not.toContain('foreign-buy')
    expect(offeredFor(['us:AAPL'])).not.toContain('margin-up')
    expect(offeredFor(['tse:t00'])).not.toContain('trust-buy')
  })
})
