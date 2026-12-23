import { describe, expect, it } from 'vitest'

import fixture from '../../../../tests/fixtures/yahoo/broker-trades-2330.json'
import { normalizeBrokerTrades, yahooBrokerTradesSchema } from './broker-trades'

describe('normalizeBrokerTrades (2330, 30 days to 12/04, recorded 2026-12-07)', () => {
  const days = normalizeBrokerTrades(yahooBrokerTradesSchema.parse(fixture))

  it('returns the days oldest first', () => {
    expect(days).toHaveLength(30)
    expect(days[0]?.date).toBe('2026-10-22')
    expect(days.at(-1)?.date).toBe('2026-12-04')
  })

  it('signs sellers negative though Yahoo writes their volume as a positive number', () => {
    const dec4 = days.at(-1)!
    expect(dec4.topBuyers[0]).toEqual({ name: '臺銀證券', buy: 5228, sell: 35, net: 5193 })
    expect(dec4.topSellers[0]).toEqual({ name: '美林證券', buy: 118, sell: 3241, net: -3123 })
  })

  it("keeps Yahoo's net, which equals the 15 buyers plus the 15 sellers", () => {
    const dec4 = days.at(-1)!
    const sum = [...dec4.topBuyers, ...dec4.topSellers].reduce((s, b) => s + b.net, 0)
    expect(dec4.net).toBe(-2206)
    expect(sum).toBe(dec4.net)
  })

  it('leaves out the empty rows a short ranking is padded with, but not a broken one', () => {
    const day = fixture.list[0]!
    const padded = { list: [{ ...day, sellerRankList: [...day.sellerRankList, {}] }] }
    const [read] = normalizeBrokerTrades(yahooBrokerTradesSchema.parse(padded))
    expect(read!.topSellers).toHaveLength(day.sellerRankList.length)
    const broken = { list: [{ ...day, sellerRankList: [{ name: '凱基台北' }] }] }
    expect(yahooBrokerTradesSchema.safeParse(broken).success).toBe(false)
  })
})
