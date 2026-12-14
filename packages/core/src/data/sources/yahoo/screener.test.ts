import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../../http/rate-limiter'

import high240 from '../../../../tests/fixtures/yahoo/screener-high240.json'
import ma20Up from '../../../../tests/fixtures/yahoo/screener-ma20-up.json'
import { fetchYahooScreenerCount, normalizeScreenerCount, screenerResultSchema } from './screener'

vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

// Recorded 2026-12-11 12:4x Taipei: signed out, two rows listed but the total counts them all.
describe('Yahoo screener counts', () => {
  it('reads the full count and the result time, not the two rows listed', () => {
    const parsed = screenerResultSchema.parse(high240)
    expect(high240.screenerResultQuotes).toHaveLength(2)
    expect(normalizeScreenerCount(parsed)).toEqual({
      count: high240.screenerResultQuotesTotal,
      time: Date.parse('2026-12-11T12:20:00+08:00'),
      fields: {},
    })
  })

  // Recorded 2026-12-14 14:4x: the moving-average criteria say they compare the previous close.
  it('reads the columns a criterion adds', () => {
    expect(normalizeScreenerCount(screenerResultSchema.parse(ma20Up))).toEqual({
      count: 537,
      time: Date.parse('2026-12-14T14:30:00+08:00'),
      fields: { price1D: '股價(前一日)' },
    })
    // A changed shape there loses the columns, not the count other criteria rely on.
    for (const odd of ['price1D', ['x'], { price1D: 1 }]) {
      const parsed = screenerResultSchema.parse({ ...ma20Up, screenerResultFields: odd })
      const { count, fields } = normalizeScreenerCount(parsed)
      expect([count, fields]).toEqual([537, {}])
    }
  })

  it('sends the criteria JSON-encoded twice, as the page does', async () => {
    let raw = ''
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        raw = url
        return new Response(JSON.stringify(high240))
      }),
    )
    await fetchYahooScreenerCount([{ id: 'lowestPrice', values: ['lowestPriceIn240Days'] }])
    const criteria = decodeURIComponent(/criteria=([^;]+)/.exec(raw)![1]!)
    expect(JSON.parse(JSON.parse(criteria))).toEqual({
      criteria: [{ id: 'lowestPrice', values: ['lowestPriceIn240Days'] }],
    })
  })

  it('rejects a count that is not a whole number', () => {
    expect(() =>
      normalizeScreenerCount({ screenerResultQuotesTotal: -1, screenerResultDataTime: null }),
    ).toThrow(/screener total/)
  })
})
