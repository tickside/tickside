import { describe, expect, it } from 'vitest'

import credits from '../../../../tests/fixtures/yahoo/credits-0050.json'
import trades from '../../../../tests/fixtures/yahoo/trades-2330.json'
import { normalizeCredits, normalizeTrades, yahooCreditsSchema, yahooTradesSchema } from './chips'

// Expected values are TWSE's own reports for 2026-12-04 (T86 and MI_MARGN), in lots.

describe('normalizeTrades (2330, recorded 2026-12-07)', () => {
  const days = normalizeTrades(yahooTradesSchema.parse(trades))

  it('orders days oldest first', () => {
    expect(days).toHaveLength(30)
    expect(days.at(-1)?.date).toBe('2026-12-04')
    expect(days.every((d, i) => i === 0 || days[i - 1]!.date < d.date)).toBe(true)
  })

  it('matches TWSE T86 in lots for each investor group', () => {
    const last = days.at(-1)!
    // T86: 外陸資 −6,848,017 股、投信 −336,637、自營商 −634,277、合計 −7,818,931.
    expect(last.foreign).toEqual({ buy: 13_967, sell: 20_815, net: -6848 })
    expect(last.trust.net).toBe(-337)
    expect(last.dealer.net).toBe(-634)
    expect(last.total.net).toBe(-7819)
    expect(last.foreignHolding).toBe(0.6756)
  })
})

describe('normalizeCredits (0050, recorded 2026-12-07)', () => {
  const days = normalizeCredits(yahooCreditsSchema.parse(credits))

  it('matches TWSE MI_MARGN for margin, short and offset', () => {
    const last = days.at(-1)!
    expect(last.date).toBe('2026-12-04')
    expect(last.margin).toEqual({
      buy: 1965,
      sell: 2723,
      repay: 38,
      balance: 42_323,
      limit: 6_644_125,
    })
    expect(last.short).toEqual({ buy: 114, sell: 146, repay: 0, balance: 792, limit: 6_644_125 })
    expect(last.offset).toBe(40)
    expect(last.lending.balance).toBe(240_278)
  })
})
