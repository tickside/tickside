import { describe, expect, it } from 'vitest'

import { alertSentence, describeConditions, repeatHint, repeatLabel } from './text'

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
  const once = { repeat: 'once', cooldownMinutes: 10, conditions: [] } as const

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

  it('keeps a space between a code and 任一檔', () => {
    expect(alertSentence('台積電 2330、鴻海 2317', '外資連買 ≥ 3 天', once, true)).toBe(
      '台積電 2330、鴻海 2317 任一檔外資連買 ≥ 3 天時通知，每檔只通知一次',
    )
  })
})

describe('repeat words', () => {
  const chips = [{ metric: 'foreign-net', op: 'lte', value: -1000 }] as const
  const price = [{ metric: 'price', op: 'gte', value: 100 }] as const

  it('show the interval of 每次成立 only for intraday alerts', () => {
    const rearm = { repeat: 'rearm', cooldownMinutes: 30 } as const
    expect(repeatLabel({ ...rearm, conditions: price })).toBe('每次重新成立（間隔 30 分鐘）')
    expect(repeatLabel({ ...rearm, conditions: chips })).toBe('每次重新成立')
    expect(repeatLabel({ ...rearm, conditions: price, extendedHours: true })).toBe(
      '每次重新成立（間隔 30 分鐘） · 含盤前、盤後與夜間',
    )
    expect(alertSentence('台積電 2330', '價格 ≥ 100', { ...rearm, conditions: price }, false)).toBe(
      '台積電 2330 價格 ≥ 100 時通知，每次重新成立都通知（間隔 30 分鐘）',
    )
    expect(
      alertSentence('台積電 2330', '外資賣超 ≥ 1,000 張', { ...rearm, conditions: chips }, false),
    ).toBe('台積電 2330 外資賣超 ≥ 1,000 張時通知，每次重新成立都通知')
  })

  it('explain post-close repeats by data day', () => {
    expect(repeatHint('rearm', false)).toMatch(/間隔$/)
    expect(repeatHint('rearm', true)).toContain('資料日')
    expect(repeatHint('rearm', true)).not.toContain('間隔')
    expect(repeatHint('daily', true)).toContain('資料日')
  })
})
