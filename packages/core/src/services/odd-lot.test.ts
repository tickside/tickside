import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../data/http/rate-limiter'

import afterHours from '../../tests/fixtures/mis/stock-info-after-hours-odd.json'
import intraday from '../../tests/fixtures/mis/odd-info.json'
import { fetchOddLot, hasOddLots } from './odd-lot'

// Requests are what is counted here, not the source's pace.
vi.mock('../data/http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

describe('hasOddLots', () => {
  it('is true for TWSE / TPEx stocks and ETFs; false for warrants, indices, futures and US', () => {
    expect(hasOddLots('tse:2330')).toBe(true)
    expect(hasOddLots('otc:6488')).toBe(true)
    expect(hasOddLots('tse:1101B')).toBe(true)
    expect(hasOddLots('tse:0050')).toBe(true)
    expect(hasOddLots('otc:00679B')).toBe(true)
    // A warrant: MIS answers getOddInfo without a book (verified 2026-12-08).
    expect(hasOddLots('tse:084455')).toBe(false)
    expect(hasOddLots('otc:714012')).toBe(false)
    expect(hasOddLots('tse:t00')).toBe(false)
    expect(hasOddLots('fut:WTX&')).toBe(false)
    expect(hasOddLots('us:AAPL')).toBe(false)
  })
})

describe('fetchOddLot', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks getOddInfo for the intraday book and getStockInfo for the auction', async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(
      async (url) =>
        new Response(JSON.stringify(url.includes('getOddInfo') ? intraday : afterHours)),
    )
    vi.stubGlobal('fetch', fetchMock)
    const result = await fetchOddLot('tse:2330')
    expect(result.intraday).toMatchObject({ ok: true, value: { volume: 1_980_708 } })
    expect(result.afterHours).toMatchObject({ ok: true, value: { volume: 42_794 } })
    const endpoints = fetchMock.mock.calls.map(([url]) => url.split('?')[0]!.split('/').at(-1)!)
    expect(endpoints.toSorted((a, b) => a.localeCompare(b))).toEqual([
      'getOddInfo.jsp',
      'getStockInfo.jsp',
    ])
  })

  it('keeps the intraday book when the auction request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('getOddInfo')
          ? new Response(JSON.stringify(intraday))
          : new Response('busy', { status: 503 }),
      ),
    )
    const result = await fetchOddLot('tse:2330')
    expect(result.intraday.ok).toBe(true)
    expect(result.afterHours.ok).toBe(false)
  })

  it('refuses an instrument without odd lots instead of asking MIS', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchOddLot('tse:t00')).rejects.toThrow('No odd-lot trading')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
