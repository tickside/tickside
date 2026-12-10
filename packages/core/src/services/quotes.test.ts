import { afterEach, describe, expect, it, vi } from 'vitest'

import misFixture from '../../tests/fixtures/mis/stock-info.json'
import nasdaqPre from '../../tests/fixtures/nasdaq/watchlist-pre.json'
import taifexDay from '../../tests/fixtures/taifex/mis-quote-list-txf-day.json'
import yahooTaiwan from '../../tests/fixtures/yahoo/stock-list-limit-up.json'
import yahooQuotes from '../../tests/fixtures/yahoo/stock-list.json'
import { fetchQuoteBatch, fetchQuoteGroup, inFuturesGap, quoteGroupOf } from './quotes'

afterEach(() => vi.unstubAllGlobals())

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))
const unavailable = () => Promise.resolve(new Response('nope', { status: 503 }))

/**
 * Answers MIS and Yahoo requests and records which hosts were hit. Yahoo's handler sees the URL,
 * so a test can answer the Taiwan group and the other group differently.
 */
function stubSources(mis: () => Promise<Response>, yahoo: (url: string) => Promise<Response>) {
  const hosts: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const isMis = url.includes('mis.twse')
      hosts.push(isMis ? 'mis' : 'yahoo')
      return isMis ? mis() : yahoo(url)
    }),
  )
  return hosts
}

const taiwanUrl = (url: string) => /\.TWO?\b|%5ETW/.test(url)

describe('quoteGroupOf', () => {
  it('groups Taiwan securities and indices apart from futures and US stocks', () => {
    expect(quoteGroupOf('tse:2330')).toBe('tw')
    expect(quoteGroupOf('otc:6488')).toBe('tw')
    expect(quoteGroupOf('tse:t00')).toBe('tw')
    expect(quoteGroupOf('fut:WTX&')).toBe('other')
    expect(quoteGroupOf('us:NVDA')).toBe('other')
  })
})

describe('fetchQuoteGroup', () => {
  it('names the source that answered, so callers compare quote times within one source', async () => {
    stubSources(() => json(misFixture), unavailable)
    expect((await fetchQuoteGroup('tw', ['tse:2330'])).source).toBe('mis')
    stubSources(unavailable, () => json(yahooTaiwan))
    expect((await fetchQuoteGroup('tw', ['tse:2330'])).source).toBe('yahoo')
  })
})

describe('fetchQuoteBatch', () => {
  it('quotes Taiwan securities from Yahoo, not MIS, whose last trade can be minutes old', async () => {
    // Regression (2026-12-10): MIS's `trade.z` showed 2454 at 3785 seven minutes after it had
    // moved to 3760, so the header disagreed with the intraday chart (data-sources §1.1).
    const hosts = stubSources(
      () => json(misFixture),
      () => json(yahooTaiwan),
    )
    const batch = await fetchQuoteBatch(['tse:2330', 'tse:3715'])
    expect(hosts).toEqual(['yahoo'])
    expect(batch.quotes['tse:2330']).toMatchObject({ price: 2115 })
    expect(batch.quotes['tse:3715']?.bids[0]).toEqual({ price: 'market', size: 9123 })
    expect(batch.fallbacks).toEqual([])
  })

  it('keeps the quotes of a group that answered when the other one fails', async () => {
    stubSources(unavailable, (url) => (taiwanUrl(url) ? json(yahooTaiwan) : unavailable()))
    const batch = await fetchQuoteBatch(['tse:2330', 'us:NVDA'])
    expect(batch.quotes['tse:2330']?.price).toBe(2115)
    expect(batch.quotes['us:NVDA']).toBeUndefined()
    expect(batch.failed).toEqual([
      { source: 'yahoo', ids: ['us:NVDA'], reason: '[yahoo] http: HTTP 503' },
    ])
    expect(batch.fallbacks).toEqual([])
  })

  it('quotes Taiwan securities and indices from MIS when Yahoo fails, and says so', async () => {
    const hosts = stubSources(() => json(misFixture), unavailable)
    const batch = await fetchQuoteBatch(['tse:2330', 'tse:t00', 'otc:o00'])
    expect(hosts).toEqual(['yahoo', 'mis'])
    expect(batch.quotes['tse:2330']?.price).toBe(2315)
    expect(batch.quotes['tse:t00']?.price).toEqual(expect.any(Number))
    expect(batch.failed).toEqual([])
    expect(batch.fallbacks).toEqual([
      {
        from: 'yahoo',
        to: 'mis',
        reason: '[yahoo] http: HTTP 503',
        ids: ['tse:2330', 'tse:t00', 'otc:o00'],
      },
    ])
  })

  it('has no fallback for futures and US stocks', async () => {
    const hosts = stubSources(() => json(misFixture), unavailable)
    const batch = await fetchQuoteBatch(['fut:WTX&'])
    expect(hosts).toEqual(['yahoo'])
    expect(batch.failed).toEqual([
      { source: 'yahoo', ids: ['fut:WTX&'], reason: '[yahoo] http: HTTP 503' },
    ])
  })

  it("reports Yahoo's own error when MIS fails too", async () => {
    stubSources(unavailable, () => Promise.reject(new TypeError('Failed to fetch')))
    const batch = await fetchQuoteBatch(['tse:2330'])
    expect(batch.quotes).toEqual({})
    expect(batch.failed).toEqual([
      { source: 'yahoo', ids: ['tse:2330'], reason: expect.stringContaining('[yahoo]') },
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
    const { quotes } = await fetchQuoteGroup('other', ['fut:WTX&', 'us:AAPL'], undefined, gapTime)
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
    const { quotes } = await fetchQuoteGroup('other', ['fut:WTX&'], undefined, gapTime)
    expect(quotes['fut:WTX&']).toMatchObject({ price: null, prevClose: 42_022 })
  })

  it('does not ask TAIFEX outside the gap: a priceless thin contract at night stays as is', async () => {
    const calls = stub(() => json(taifexDay))
    const night = new Date('2026-12-08T17:00:00+08:00')
    const { quotes } = await fetchQuoteGroup('other', ['fut:WTX&'], undefined, night)
    expect(quotes['fut:WTX&']!.price).toBeNull()
    expect(calls.map((c) => c.host)).toEqual(['yahoo'])
  })

  it('does not ask TAIFEX when Yahoo has a price', async () => {
    const calls = stub(() => json(taifexDay), yahooQuotes)
    await fetchQuoteGroup('other', ['fut:WTX&'], undefined, gapTime)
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
      'other',
      ['us:AAPL', 'fut:WTX&'],
      undefined,
      preMarket,
      on,
    )
    const yahooOnly = await (async () => {
      stubNasdaq(() => unavailable())
      return (await fetchQuoteGroup('other', ['us:AAPL'], undefined, preMarket, on)).quotes[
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
    const { quotes } = await fetchQuoteGroup('other', ['us:AAPL'], undefined, preMarket, on)
    expect(quotes['us:AAPL']?.extended).toBeUndefined()
  })

  it('keeps the quotes as they are when Nasdaq fails', async () => {
    stubNasdaq(unavailable)
    const { quotes } = await fetchQuoteGroup('other', ['us:AAPL'], undefined, preMarket, on)
    expect(quotes['us:AAPL']?.price).toEqual(expect.any(Number))
    expect(quotes['us:AAPL']?.extended).toBeUndefined()
  })

  it('does not ask Nasdaq during the regular session, nor without US ids', async () => {
    const hosts = stubNasdaq(() => json(nasdaqPre))
    await fetchQuoteGroup(
      'other',
      ['us:AAPL'],
      undefined,
      new Date('2026-12-08T11:00:00-05:00'),
      on,
    )
    await fetchQuoteGroup('other', ['fut:WTX&'], undefined, preMarket, on)
    expect(hosts).toEqual(['yahoo', 'yahoo'])
  })

  it('does not ask Nasdaq unless the caller opts in (the extension lacks the permission)', async () => {
    const hosts = stubNasdaq(() => json(nasdaqPre))
    const { quotes } = await fetchQuoteGroup('other', ['us:AAPL'], undefined, preMarket)
    expect(hosts).toEqual(['yahoo'])
    expect(quotes['us:AAPL']?.extended).toBeUndefined()
  })
})
