import { describe, expect, it } from 'vitest'

import { alertSentence, describeConditions } from './text'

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

describe('alertSentence', () => {
  const once = { repeat: 'once', cooldownMinutes: 10 } as const

  it('reads as one sentence for one instrument or many', () => {
    expect(alertSentence('台積電 2330', '跌幅 ≥ 3%', once, false)).toBe(
      '台積電 2330 跌幅 ≥ 3% 時通知，只通知一次',
    )
    expect(alertSentence('群組「自選」', '觸及漲停', once, true)).toBe(
      '群組「自選」任一檔觸及漲停時通知，每檔只通知一次',
    )
  })

  it('keeps a space between 任一檔 and a condition in Latin letters', () => {
    expect(alertSentence('台積電等 3 檔', 'RSI(14) ≥ 70', once, true)).toBe(
      '台積電等 3 檔任一檔 RSI(14) ≥ 70 時通知，每檔只通知一次',
    )
  })
})
