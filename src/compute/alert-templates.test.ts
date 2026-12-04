import { describe, expect, it } from 'vitest'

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
