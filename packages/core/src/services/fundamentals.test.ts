import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../data/http/rate-limiter'

import dividends from '../../tests/fixtures/yahoo/dividends-2330.json'
import month from '../../tests/fixtures/yahoo/revenues-month-2330.json'
import { fetchFundamentals } from './fundamentals'

vi.mock('../data/http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => vi.unstubAllGlobals())

describe('fetchFundamentals', () => {
  it('fetches only the parts asked for, and keeps the others when one fails', async () => {
    const urls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url)
        if (url.includes('period=month')) return new Response(JSON.stringify(month))
        if (url.includes('dividendsByYear')) return new Response(JSON.stringify(dividends))
        return new Response('nope', { status: 503 })
      }),
    )
    const result = await fetchFundamentals('tse:2330', ['revenue', 'dividends', 'calendar'])
    expect(urls).toHaveLength(3)
    expect(result.revenue).toMatchObject({ ok: true, value: expect.any(Array) })
    expect(result.dividends).toMatchObject({ ok: true })
    expect(result.calendar).toEqual({ ok: false, reason: '[yahoo] http: HTTP 503' })
    expect(result).not.toHaveProperty('peRiver')
    expect(result).not.toHaveProperty('earnings')
  })
})
