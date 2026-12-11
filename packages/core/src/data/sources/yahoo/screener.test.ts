import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../../http/rate-limiter'

import high240 from '../../../../tests/fixtures/yahoo/screener-high240.json'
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
    })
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
