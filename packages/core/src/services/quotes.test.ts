import { afterEach, describe, expect, it, vi } from 'vitest'

import misFixture from '../../tests/fixtures/mis/stock-info.json'
import nasdaqPre from '../../tests/fixtures/nasdaq/watchlist-pre.json'
import taifexDay from '../../tests/fixtures/taifex/mis-quote-list-txf-day.json'
import yahooIndices from '../../tests/fixtures/yahoo/stock-list-indices.json'
import yahooQuotes from '../../tests/fixtures/yahoo/stock-list.json'
import {
  fetchQuoteBatch,
  fetchQuoteGroup,
  followsRegularClose,
  inFuturesGap,
  quoteSourceOf,
} from './quotes'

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

const at = (dateTime: string) => inFuturesGap(new Date(`${dateTime}+08:00`))

describe('inFuturesGap', () => {
  it('is 13:45 until 15:00 on weekdays, Taipei', () => {
    expect(at('2026-12-08T13:44:00')).toBe(false)
    expect(at('2026-12-08T13:45:00')).toBe(true)
    expect(at('2026-12-08T14:59:00')).toBe(true)
    expect(at('2026-12-08T15:00:00')).toBe(false)
    expect(at('2026-12-08T03:00:00')).toBe(false)
    // Saturday
    expect(at('2026-12-12T14:30:00')).toBe(false)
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

  it('does not ask TAIFEX outside the gap: a priceless thin contract at night stays as is', async () => {
    const calls = stub(() => json(taifexDay))
    const night = new Date('2026-12-08T17:00:00+08:00')
    const { quotes } = await fetchQuoteGroup('yahoo', ['fut:WTX&'], undefined, night)
    expect(quotes['fut:WTX&']!.price).toBeNull()
    expect(calls.map((c) => c.host)).toEqual(['yahoo'])
  })

  it('does not ask TAIFEX when Yahoo has a price', async () => {
    const calls = stub(() => json(taifexDay), yahooQuotes)
    await fetchQuoteGroup('yahoo', ['fut:WTX&'], undefined, gapTime)
    expect(calls.map((c) => c.host)).toEqual(['yahoo'])
  })
})

/**
 * Yahoo's recorded list with AAPL at the 2026-12-07 regular close (349.46), the close the
 * recorded 2026-12-08 pre-market trades follow.
 */
const yahooAfterClose = structuredClone(yahooQuotes)
;(function setAaplTime(node: unknown): void {
  if (Array.isArray(node)) node.forEach(setAaplTime)
  else if (node && typeof node === 'object') {
    if ('symbol' in node && node.symbol === 'AAPL') {
      Object.assign(node, { regularMarketTime: '2026-12-07T21:00:01Z' })
    } else Object.values(node).forEach(setAaplTime)
  }
})(yahooAfterClose)

/** Answers Nasdaq from `nasdaq` and Yahoo from `yahoo`; records the hosts asked. */
function stubNasdaq(nasdaq: () => Promise<Response>, yahoo: unknown = yahooAfterClose) {
  const hosts: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const isNasdaq = url.includes('api.nasdaq.com')
      hosts.push(isNasdaq ? 'nasdaq' : 'yahoo')
      return isNasdaq ? nasdaq() : json(yahoo)
    }),
  )
  return hosts
}

describe('fetchQuoteGroup: US extended hours (ADR 0016)', () => {
  const preMarket = new Date('2026-12-08T05:30:00-05:00')
  const on = { extendedHours: true }

  it('adds the last pre-market trade beside the regular figures, which stay', async () => {
    stubNasdaq(() => json(nasdaqPre))
    const { quotes } = await fetchQuoteGroup(
      'yahoo',
      ['us:AAPL', 'fut:WTX&'],
      undefined,
      preMarket,
      on,
    )
    const yahooOnly = await (async () => {
      stubNasdaq(() => unavailable())
      return (await fetchQuoteGroup('yahoo', ['us:AAPL'], undefined, preMarket, on)).quotes[
        'us:AAPL'
      ]
    })()
    const { extended, ...regular } = quotes['us:AAPL']!
    expect(regular).toEqual(yahooOnly)
    expect(extended).toEqual({
      session: '盤前',
      price: 348.5298,
      change: expect.closeTo(348.5298 - yahooOnly!.price!, 8),
      time: Date.parse('2026-12-08T05:21:00-05:00'),
    })
    expect(quotes['fut:WTX&']?.extended).toBeUndefined()
  })

  it('attaches nothing when the quote is not the close the trade follows', async () => {
    // The recorded Yahoo AAPL is the 2026-12-02 close: a change against it would span days.
    stubNasdaq(() => json(nasdaqPre), yahooQuotes)
    const { quotes } = await fetchQuoteGroup('yahoo', ['us:AAPL'], undefined, preMarket, on)
    expect(quotes['us:AAPL']?.extended).toBeUndefined()
  })

  it('keeps the quotes as they are when Nasdaq fails', async () => {
    stubNasdaq(unavailable)
    const { quotes } = await fetchQuoteGroup('yahoo', ['us:AAPL'], undefined, preMarket, on)
    expect(quotes['us:AAPL']?.price).toEqual(expect.any(Number))
    expect(quotes['us:AAPL']?.extended).toBeUndefined()
  })

  it('does not ask Nasdaq during the regular session, nor without US ids', async () => {
    const hosts = stubNasdaq(() => json(nasdaqPre))
    await fetchQuoteGroup(
      'yahoo',
      ['us:AAPL'],
      undefined,
      new Date('2026-12-08T11:00:00-05:00'),
      on,
    )
    await fetchQuoteGroup('yahoo', ['fut:WTX&'], undefined, preMarket, on)
    expect(hosts).toEqual(['yahoo', 'yahoo'])
  })

  it('does not ask Nasdaq unless the caller opts in (the extension lacks the permission)', async () => {
    const hosts = stubNasdaq(() => json(nasdaqPre))
    const { quotes } = await fetchQuoteGroup('yahoo', ['us:AAPL'], undefined, preMarket)
    expect(hosts).toEqual(['yahoo'])
    expect(quotes['us:AAPL']?.extended).toBeUndefined()
  })
})

const follows = (quoteTime: string, tradeTime: string) =>
  followsRegularClose({ time: Date.parse(quoteTime) }, Date.parse(tradeTime))

describe('followsRegularClose', () => {
  it('pairs post-market with the same day, pre-market and overnight with the trading day before', () => {
    const mondayClose = '2026-12-07T16:00:01-05:00'
    expect(follows(mondayClose, '2026-12-07T17:30:00-05:00')).toBe(true)
    expect(follows(mondayClose, '2026-12-07T22:00:00-05:00')).toBe(true)
    expect(follows(mondayClose, '2026-12-08T02:00:00-05:00')).toBe(true)
    expect(follows(mondayClose, '2026-12-08T05:30:00-05:00')).toBe(true)
    expect(follows('2026-12-04T16:00:01-05:00', '2026-12-08T05:30:00-05:00')).toBe(false)
  })

  it('reaches back over weekends and holidays', () => {
    const friday = '2026-12-04T16:00:01-05:00'
    expect(follows(friday, '2026-12-06T21:30:00-05:00')).toBe(true) // Sunday overnight
    expect(follows(friday, '2026-12-07T05:00:00-05:00')).toBe(true) // Monday pre-market
    // Thanksgiving (Thursday 2026-11-26) evening's overnight follows Wednesday's close.
    expect(follows('2026-11-25T16:00:01-05:00', '2026-11-26T22:00:00-05:00')).toBe(true)
  })

  it('waits for Yahoo’s delayed quote to reach the close, but takes an early close', () => {
    // 16:05 post-market trade while Yahoo's 15-minute-delayed quote is still at 15:50.
    expect(follows('2026-12-07T15:50:00-05:00', '2026-12-07T16:05:00-05:00')).toBe(false)
    // Black Friday closes at 13:00; Monday's pre-market follows it.
    expect(follows('2026-11-27T13:00:01-05:00', '2026-11-30T05:00:00-05:00')).toBe(true)
  })
})
