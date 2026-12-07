import { afterEach, describe, expect, it, vi } from 'vitest'

import misFixture from '../../tests/fixtures/mis/stock-info.json'
import yahooIndices from '../../tests/fixtures/yahoo/stock-list-indices.json'
import { fetchQuoteBatch, quoteSourceOf } from './quotes'

afterEach(() => vi.unstubAllGlobals())

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))
const unavailable = () => Promise.resolve(new Response('nope', { status: 503 }))

/** Answers MIS and Yahoo requests from the given handlers and records which hosts were hit. */
function stubSources(mis: () => Promise<Response>, yahoo: () => Promise<Response>) {
  const hosts: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const isMis = url.includes('mis.twse')
      hosts.push(isMis ? 'mis' : 'yahoo')
      return isMis ? mis() : yahoo()
    }),
  )
  return hosts
}

describe('quoteSourceOf', () => {
  it('routes Taiwan securities to MIS and the rest to Yahoo', () => {
    expect(quoteSourceOf('tse:2330')).toBe('mis')
    expect(quoteSourceOf('otc:6488')).toBe('mis')
    expect(quoteSourceOf('fut:WTX&')).toBe('yahoo')
    expect(quoteSourceOf('us:NVDA')).toBe('yahoo')
  })
})

describe('fetchQuoteBatch', () => {
  it('keeps the quotes of a source that answered when the other one fails', async () => {
    stubSources(() => json(misFixture), unavailable)
    const batch = await fetchQuoteBatch(['tse:2330', 'us:NVDA'])
    expect(batch.quotes['tse:2330']?.price).toEqual(expect.any(Number))
    expect(batch.quotes['us:NVDA']).toBeUndefined()
    expect(batch.failed).toEqual([
      { source: 'yahoo', ids: ['us:NVDA'], reason: '[yahoo] http: HTTP 503' },
    ])
    expect(batch.fallbacks).toEqual([])
  })

  it('quotes Taiwan indices from Yahoo when MIS fails, and says so', async () => {
    const hosts = stubSources(unavailable, () => json(yahooIndices))
    const batch = await fetchQuoteBatch(['tse:t00', 'otc:o00'])
    expect(hosts).toEqual(['mis', 'yahoo'])
    expect(batch.quotes['tse:t00']?.price).toEqual(expect.any(Number))
    expect(batch.quotes['otc:o00']?.price).toEqual(expect.any(Number))
    expect(batch.failed).toEqual([])
    expect(batch.fallbacks).toEqual([
      { from: 'mis', to: 'yahoo', reason: '[mis] http: HTTP 503', ids: ['tse:t00', 'otc:o00'] },
    ])
  })

  it("reports MIS's own error when the fallback fails too", async () => {
    stubSources(unavailable, () => Promise.reject(new TypeError('Failed to fetch')))
    const batch = await fetchQuoteBatch(['tse:2330'])
    expect(batch.quotes).toEqual({})
    expect(batch.failed).toEqual([
      { source: 'mis', ids: ['tse:2330'], reason: '[mis] http: HTTP 503' },
    ])
  })
})
