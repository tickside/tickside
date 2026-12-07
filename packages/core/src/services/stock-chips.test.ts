import { afterEach, describe, expect, it, vi } from 'vitest'

import trades from '../../tests/fixtures/yahoo/trades-2330.json'
import { fetchStockChips } from './stock-chips'

afterEach(() => vi.unstubAllGlobals())

describe('fetchStockChips', () => {
  it('returns the requested window, summarizes over 20 days, and survives a failing half', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url)
        return Promise.resolve(
          url.includes('tradesWithQuoteStats')
            ? new Response(JSON.stringify(trades))
            : new Response('{"message":"request failed"}', { status: 400 }),
        )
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
    expect(urls.every((url) => url.includes('limit=21'))).toBe(true)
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
  })
})
