import { describe, expect, it } from 'vitest'

import { normalizeBrokerTrades } from '@tickside/core/data/sources/yahoo/broker-trades'

import brokerTrades from '../../../../packages/core/tests/fixtures/yahoo/broker-trades-2330.json'
import { brokerRanking, brokersView, volumeByDate } from './chips'

// 2330, 2026-10-22 … 2026-12-04, oldest first.
const days = normalizeBrokerTrades(brokerTrades)

const bar = (iso: string, volume: number) => ({
  time: Date.parse(iso) / 1000,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
  volume,
})
const nets = (rows: { net: number }[]) => rows.map((r) => r.net)

describe('volumeByDate', () => {
  it('keys daily bars by their Taipei date (Yahoo stamps them at Taipei midnight, UTC the day before)', () => {
    const map = volumeByDate([
      bar('2026-12-02T16:00:00Z', 20_000),
      bar('2026-12-03T16:00:00Z', 26_667),
    ])
    expect(map?.get('2026-12-04')).toBe(26_667)
    expect(map?.get('2026-12-03')).toBe(20_000)
  })

  it('gives no volumes, rather than an empty table, when the bars are missing', () => {
    // An empty table would blank the concentration without saying the volumes are missing.
    expect(volumeByDate([])).toBeNull()
  })
})

describe('brokersView', () => {
  const volumes = new Map(days.map((d) => [d.date, 26_667]))

  it('sums the top-15 net over 1, 5 and 20 days from the newest day back', () => {
    const view = brokersView(days, volumes)!
    expect(view.net[1]).toBe(-2206)
    // 12/4 −2,206, 12/3 +206, 12/2 +5,002, 12/1 +1,254, 11/30 +6,152 (Yahoo's own totals).
    expect(view.net[5]).toBe(-2206 + 206 + 5002 + 1254 + 6152)
    expect(view.net[20]).toBe(days.slice(-20).reduce((s, d) => s + d.net, 0))
  })

  it("matches Yahoo's one-day rate for 2330 on 12/4 with a sign", () => {
    const view = brokersView(days, new Map([...volumes, ['2026-12-04', 26_667]]))!
    expect(view.concentration[1]).toBe(-0.082724)
    expect(view.volumeMissing).toBe(false)
  })

  it('keeps the branches when the volumes are missing, without any concentration', () => {
    const view = brokersView(days, null)!
    expect(view.volumeMissing).toBe(true)
    expect(view.concentration).toEqual({ 1: null, 5: null, 20: null })
    expect(view.net[1]).toBe(-2206)
  })

  it('leaves the longer sums empty when fewer days exist', () => {
    const view = brokersView(days.slice(-3), volumes)!
    expect(view.net[5]).toBeNull()
    expect(view.net[20]).toBeNull()
    expect(view.concentration[5]).toBeNull()
    expect(brokersView([], volumes)).toBeNull()
  })
})

describe('brokerRanking', () => {
  it('lists one day exactly, with each branch’s buy and sell', () => {
    const { buyers, sellers, span } = brokerRanking(days, 1)
    expect(span).toBe(1)
    expect(buyers[0]).toEqual({ name: '臺銀證券', buy: 5228, sell: 35, net: 5193, days: 1 })
    expect(sellers[0]).toEqual({ name: '美林證券', buy: 118, sell: 3241, net: -3123, days: 1 })
    expect(buyers.every((b) => b.net > 0)).toBe(true)
    expect(sellers.every((s) => s.net < 0)).toBe(true)
  })

  it('sums a window over the days each branch ranked, largest each way first', () => {
    const { buyers, sellers, span } = brokerRanking(days, 5)
    expect(span).toBe(5)
    expect(nets(buyers)).toEqual(nets(buyers).toSorted((a, b) => b - a))
    expect(nets(sellers)).toEqual(nets(sellers).toSorted((a, b) => a - b))
    expect(buyers[0]!.buy).toBeNull()
    // A branch's total is the sum of its nets on the five days it ranked, no more.
    const top = buyers[0]!
    const ranked = days
      .slice(-5)
      .flatMap((d) => [...d.topBuyers, ...d.topSellers])
      .filter((f) => f.name === top.name)
    expect(top.days).toBe(ranked.length)
    expect(top.net).toBe(ranked.reduce((s, f) => s + f.net, 0))
    expect(top.days).toBeLessThanOrEqual(5)
    // Net buyers and net sellers stay apart: no branch appears on both sides.
    expect(buyers.every((b) => b.net > 0)).toBe(true)
    expect(sellers.every((s) => s.net < 0)).toBe(true)
    const sellerNames = new Set(sellers.map((s) => s.name))
    expect(buyers.some((b) => sellerNames.has(b.name))).toBe(false)
  })

  it('covers only the days there are', () => {
    expect(brokerRanking(days.slice(-3), 20).span).toBe(3)
  })
})
