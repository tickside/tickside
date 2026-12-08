import { afterEach, describe, expect, it, vi } from 'vitest'

import misFixture from '../../tests/fixtures/mis/stock-info.json'
import taifexDay from '../../tests/fixtures/taifex/mis-quote-list-txf-day.json'
import yahooIndices from '../../tests/fixtures/yahoo/stock-list-indices.json'
import yahooQuotes from '../../tests/fixtures/yahoo/stock-list.json'
import { fetchQuoteBatch, fetchQuoteGroup, futuresSessionAt, quoteSourceOf } from './quotes'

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

const at = (time: string) => futuresSessionAt(new Date(`2026-12-08T${time}+08:00`))

describe('futuresSessionAt', () => {
  it('is the day session from 08:45 until the night session opens at 15:00', () => {
    expect(at('08:44:00')).toBe('night')
    expect(at('08:45:00')).toBe('day')
    expect(at('14:50:00')).toBe('day')
    expect(at('15:00:00')).toBe('night')
    expect(at('02:00:00')).toBe('night')
  })
})

describe('fetchQuoteGroup: the 14:41–15:00 futures gap', () => {
  // Yahoo's answer at 14:45: the near month with `"-"` for a price (roadmap, 2026-12-08).
  const priceless = yahooQuotes.map((row) =>
    row.symbol === 'WTX&' ? { ...row, price: { raw: '-', fmt: '-' } } : row,
  )
  const gapTime = new Date('2026-12-08T14:45:00+08:00')

  function stub(taifex: () => Promise<Response>, yahoo: unknown = priceless) {
    const calls: { host: string; body?: string }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        const isTaifex = url.includes('mis.taifex')
        calls.push({
          host: isTaifex ? 'taifex' : 'yahoo',
          body: typeof init?.body === 'string' ? init.body : undefined,
        })
        return isTaifex ? taifex() : json(yahoo)
      }),
    )
    return calls
  }

  it("fills the price from TAIFEX's day session and keeps Yahoo's name", async () => {
    const calls = stub(() => json(taifexDay))
    const { quotes } = await fetchQuoteGroup('yahoo', ['fut:WTX&', 'us:AAPL'], undefined, gapTime)
    expect(quotes['fut:WTX&']).toMatchObject({
      price: 39_069,
      prevClose: 38_911,
      name: '台指期近一',
    })
    expect(calls.filter((c) => c.host === 'taifex')).toHaveLength(1)
    expect(JSON.parse(calls.find((c) => c.host === 'taifex')!.body!)).toMatchObject({
      MarketType: '0',
      CID: 'TXF',
    })
  })

  it("keeps Yahoo's priceless quote when TAIFEX fails", async () => {
    stub(unavailable)
    const { quotes } = await fetchQuoteGroup('yahoo', ['fut:WTX&'], undefined, gapTime)
    expect(quotes['fut:WTX&']).toMatchObject({ price: null, prevClose: 42_022 })
  })

  it('does not ask TAIFEX when Yahoo has a price', async () => {
    const calls = stub(() => json(taifexDay), yahooQuotes)
    await fetchQuoteGroup('yahoo', ['fut:WTX&'], undefined, gapTime)
    expect(calls.map((c) => c.host)).toEqual(['yahoo'])
  })
})
