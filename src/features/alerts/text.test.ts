import { describe, expect, it } from 'vitest'

import { describeConditions } from './text'

describe('describeConditions', () => {
  it('shows the threshold as stored, never rounded to the tick', () => {
    // 2330 trades in 5-dollar ticks above 1,000: no decimals by default.
    expect(describeConditions([{ metric: 'price', op: 'gte', value: 2283 }], 'tse:2330')).toBe(
      '價格 ≥ 2,283',
    )
    // A 0.5 tick shows one decimal; a typed 123.45 keeps both.
    expect(describeConditions([{ metric: 'price', op: 'lte', value: 123.45 }], 'tse:2317')).toBe(
      '價格 ≤ 123.45',
    )
    expect(describeConditions([{ metric: 'change', op: 'lte', value: -0.075 }], 'tse:2330')).toBe(
      '跌幅 ≥ 7.5%',
    )
    expect(describeConditions([{ metric: 'volume', op: 'gte', value: 1500 }], 'tse:2330')).toBe(
      '成交量 ≥ 1,500 張',
    )
  })
})
