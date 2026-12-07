import { afterEach, describe, expect, it, vi } from 'vitest'

import brokerTrades from '../../tests/fixtures/yahoo/broker-trades-2330.json'
import trades from '../../tests/fixtures/yahoo/trades-2330.json'
import { fetchStockChips } from './stock-chips'

afterEach(() => vi.unstubAllGlobals())

// Daily bars carrying only the volume for the broker fixture's dates (26,667 lots on 12/04).
const brokerDates = brokerTrades.list.map((day) => day.date.slice(0, 10))
const chart = [
  {
    symbol: '2330.TW',
    chart: {
      // Yahoo stamps daily bars at Taipei midnight, the previous day in UTC.
      timestamp: brokerDates.map((date) => Date.parse(`${date}T00:00:00+08:00`) / 1000),
      indicators: {
        quote: [
          {
            open: brokerDates.map(() => 1),
            high: brokerDates.map(() => 1),
            low: brokerDates.map(() => 1),
            close: brokerDates.map(() => 1),
            volume: brokerDates.map((date) => (date === '2026-12-04' ? 26_667 : 30_000)),
          },
        ],
      },
    },
  },
]

describe('fetchStockChips', () => {
  it('returns the requested window, summarizes over 20 days, and survives a failing half', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        if (url.includes('tradesWithQuoteStats')) {
          return Promise.resolve(new Response(JSON.stringify(trades)))
        }
        if (url.includes('brokerTrades')) {
          return Promise.resolve(new Response(JSON.stringify(brokerTrades)))
        }
        if (url.includes('ApacLibraCharts'))
          return Promise.resolve(new Response(JSON.stringify(chart)))
        return Promise.resolve(new Response('{"message":"request failed"}', { status: 400 }))
      }),
    )
    const table = new Map([
      [
        '2330',
        {
          date: '2026-12-04',
          levels: [{ level: 15, holders: 1469, shares: 1, ratio: 0.8417 }],
          totalHolders: 3_343_339,
          totalShares: 1,
        },
      ],
    ])
    const chips = await fetchStockChips('tse:2330', 5, { shareholderTable: async () => table })

    // Five days shown, but enough fetched for the 20-day figures.
    const chipUrls = urls.filter((url) => /tradesWith|creditsWith/.test(url))
    expect(chipUrls).toHaveLength(2)
    expect(chipUrls.every((url) => url.includes('limit=21'))).toBe(true)
    if (!chips.institutional.ok) throw new Error(chips.institutional.reason)
    const { days, summary } = chips.institutional.value
    expect(days.map((d) => d.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
    ])
    expect(summary.date).toBe('2026-12-04')
    expect(summary.foreign).toMatchObject({ net: -6848, streak: -2 })
    expect(summary.foreign.net20).toEqual(expect.any(Number))
    expect(chips.margin).toEqual({ ok: false, reason: '[yahoo] http: HTTP 400' })
    expect(chips.holders).toMatchObject({
      ok: true,
      value: { concentration: { over1000Lots: { holders: 1469, ratio: 0.8417 } } },
    })
    // The injected table is used instead of downloading TDCC's 2.4 MB file.
    expect(urls.some((url) => url.includes('tdcc'))).toBe(false)

    // Broker concentration joins the branches' net with the day's volume from the daily bars.
    if (!chips.brokers.ok) throw new Error(chips.brokers.reason)
    expect(chips.brokers.value.days).toHaveLength(5)
    // 12/04: net −2,206 over 26,667 lots traded, Yahoo's 0.0827 with a sign.
    expect(chips.brokers.value.concentration.day1).toBe(-0.082724)
    // Totals over the fixture's 30 days, recomputed from the raw lists.
    expect(chips.brokers.value.topBuyers[0]).toEqual({ name: '臺銀證券', net: 77_501, days: 16 })
    expect(chips.brokers.value.topSellers[0]).toEqual({
      name: '摩根士丹利',
      net: -53_269,
      days: 28,
    })
    expect(chips.brokers.value.totalDays).toBe(30)
    expect(chips.brokers.value.volumeError).toBeUndefined()
  })

  it('keeps the branches when the daily bars fail, leaving only the concentration out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          url.includes('brokerTrades')
            ? new Response(JSON.stringify(brokerTrades))
            : new Response('{"message":"request failed"}', { status: 400 }),
        ),
      ),
    )
    const chips = await fetchStockChips('tse:2330', 5, { shareholderTable: async () => new Map() })
    if (!chips.brokers.ok) throw new Error(chips.brokers.reason)
    expect(chips.brokers.value.days).toHaveLength(5)
    expect(chips.brokers.value.concentration).toEqual({ day1: null, day5: null, day20: null })
    expect(chips.brokers.value.volumeError).toBe('[yahoo] http: HTTP 400')
  })
})
