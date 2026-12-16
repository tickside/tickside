import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import allBad from '../../../../tests/fixtures/nasdaq/watchlist-all-bad.json'
import badClass from '../../../../tests/fixtures/nasdaq/watchlist-bad-class.json'
import pre from '../../../../tests/fixtures/nasdaq/watchlist-pre.json'
import { SourceError } from '../../http/errors'
import type * as RateLimiter from '../../http/rate-limiter'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import {
  fetchNasdaqExtended,
  nasdaqTradeTime,
  nasdaqWatchlistSchema,
  normalizeNasdaqWatchlist,
  resetNasdaqClasses,
} from './watchlist'

vi.mock('../../http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1 }),
  }
})

beforeEach(() => resetNasdaqClasses())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('nasdaqTradeTime', () => {
  it('reads New York wall time on either side of daylight saving', () => {
    expect(nasdaqTradeTime('Dec 8, 2026 5:21 AM ET')).toBe(Date.parse('2026-12-08T05:21:00-05:00'))
    expect(nasdaqTradeTime('Dec 7, 2026 7:31 PM ET')).toBe(Date.parse('2026-12-07T19:31:00-05:00'))
    expect(nasdaqTradeTime('Jul 8, 2026 12:05 AM ET')).toBe(Date.parse('2026-07-08T00:05:00-04:00'))
    expect(nasdaqTradeTime('Jul 8, 2026 12:05 PM ET')).toBe(Date.parse('2026-07-08T12:05:00-04:00'))
    expect(nasdaqTradeTime('N/A')).toBeNull()
  })
})

describe('normalizeNasdaqWatchlist (recorded 2026-12-08 05:21 ET, pre-market)', () => {
  const trades = normalizeNasdaqWatchlist(nasdaqWatchlistSchema.parse(pre))

  it('takes the last trade with its time and session, and no change from Nasdaq', () => {
    expect(trades.get('AAPL')).toEqual({
      session: '盤前',
      price: 348.5298,
      time: Date.parse('2026-12-08T05:21:00-05:00'),
    })
    expect(trades.get('SPY')).toEqual({
      session: '盤前',
      price: 723.5563,
      time: Date.parse('2026-12-08T05:21:00-05:00'),
    })
  })

  it('names the session of the trade, which may be an earlier one', () => {
    // Nothing traded in BRK.A since the previous evening's post-market. Its netChange (-7,635) is
    // that whole day's change against the close before, which is why it is not used.
    expect(trades.get('BRK.A')).toEqual({
      session: '盤後',
      price: 865_565,
      time: Date.parse('2026-12-07T19:31:00-05:00'),
    })
  })

  it('leaves out a last trade from regular hours', () => {
    const regular = nasdaqWatchlistSchema.parse(pre)
    regular.data![0]!.lastTradeTimestamp = 'Dec 7, 2026 3:59 PM ET'
    expect(normalizeNasdaqWatchlist(regular).has('AAPL')).toBe(false)
  })
})

const only = (...symbols: string[]) => ({
  ...pre,
  data: pre.data.filter((row) => symbols.includes(row.symbol)),
})
const empty = { data: [], status: { rCode: 200, bCodeMessage: null } }

/** Serves each request from the next body (an Error rejects it), recording the URLs. */
function serve(...bodies: unknown[]) {
  const urls: string[] = []
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(decodeURIComponent(url))
    const body = bodies.shift()
    return body instanceof Error
      ? Promise.reject(body)
      : Promise.resolve(new Response(JSON.stringify(body)))
  })
  return urls
}

describe('fetchNasdaqExtended', () => {
  it('asks a rejected symbol again as an ETF, then remembers what Nasdaq said it is', async () => {
    const urls = serve(badClass, only('SPY'))
    const trades = await fetchNasdaqExtended(['us:AAPL', 'us:SPY'])
    expect(urls).toEqual([
      expect.stringContaining('symbol=aapl|stocks&symbol=spy|stocks'),
      expect.stringMatching(/symbol=spy\|etf$/),
    ])
    expect(Object.keys(trades).toSorted()).toEqual(['us:AAPL', 'us:SPY'])

    // Next time SPY goes out as an ETF straight away: one request.
    const again = serve(only('AAPL', 'SPY'))
    await fetchNasdaqExtended(['us:AAPL', 'us:SPY'])
    expect(again).toEqual([expect.stringContaining('symbol=aapl|stocks&symbol=spy|etf')])
  })

  it('treats a batch where every symbol was rejected as rejections, not a failure', async () => {
    const urls = serve(allBad, only('SPY'))
    const trades = await fetchNasdaqExtended(['us:SPY', 'us:QQQ'])
    expect(urls).toEqual([
      expect.stringContaining('symbol=spy|stocks&symbol=qqq|stocks'),
      expect.stringContaining('symbol=spy|etf&symbol=qqq|etf'),
    ])
    expect(Object.keys(trades)).toEqual(['us:SPY'])
  })

  it('does not take a symbol for an ETF until Nasdaq says so', async () => {
    // The ETF retry fails: SPY must be asked as a stock again, not stuck as an ETF.
    serve(badClass, new TypeError('network'))
    expect(Object.keys(await fetchNasdaqExtended(['us:AAPL', 'us:SPY']))).toEqual(['us:AAPL'])
    const again = serve(badClass, only('SPY'))
    await fetchNasdaqExtended(['us:AAPL', 'us:SPY'])
    expect(again[0]).toContain('symbol=spy|stocks')
    expect(again[1]).toMatch(/symbol=spy\|etf$/)
  })

  it('skips a symbol rejected as both classes for an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-08T05:30:00-05:00'))
    const urls = serve(allBad, allBad)
    expect(await fetchNasdaqExtended(['us:QQQ'])).toEqual({})
    expect(urls).toHaveLength(2)

    const skipped = serve(only('AAPL'))
    await fetchNasdaqExtended(['us:AAPL', 'us:QQQ'])
    expect(skipped).toEqual([expect.stringMatching(/symbol=aapl\|stocks$/)])

    vi.setSystemTime(new Date('2026-12-08T06:31:00-05:00'))
    const retried = serve(allBad, allBad)
    await fetchNasdaqExtended(['us:QQQ'])
    expect(retried[0]).toMatch(/symbol=qqq\|stocks$/)
  })

  it('keeps the batches that answered when another fails, and throws when none did', async () => {
    const ids = [...Array.from({ length: 20 }, (_, i) => `us:T${i}` as const), 'us:AAPL' as const]
    serve(empty, only('AAPL'))
    expect(Object.keys(await fetchNasdaqExtended(ids))).toEqual(['us:AAPL'])

    serve(new TypeError('network'), only('AAPL'))
    expect(Object.keys(await fetchNasdaqExtended(ids))).toEqual(['us:AAPL'])

    serve(new TypeError('network'), new TypeError('network'))
    await expect(fetchNasdaqExtended(ids)).rejects.toBeInstanceOf(SourceError)
  })

  it('stops asking once the signal is aborted, returning what it has', async () => {
    const controller = new AbortController()
    const urls: string[] = []
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url)
      controller.abort()
      return Promise.resolve(new Response(JSON.stringify(only('AAPL'))))
    })
    const ids = [...Array.from({ length: 20 }, (_, i) => `us:T${i}` as const), 'us:AAPL' as const]
    await fetchNasdaqExtended(ids, controller.signal).catch(() => ({}))
    expect(urls).toHaveLength(1)
  })

  it('maps Yahoo’s class separator and skips indices', async () => {
    const urls = serve(only('BRK.A'))
    const trades = await fetchNasdaqExtended(['us:BRK-A', 'us:^IXIC'])
    expect(urls).toEqual([expect.stringMatching(/symbol=brk\.a\|stocks$/)])
    expect(trades['us:BRK-A']).toMatchObject({ session: '盤後' })
  })

  it('splits more than 20 symbols into requests of 20', async () => {
    const urls = serve(empty, empty)
    const ids = Array.from({ length: 25 }, (_, i) => `us:T${i}` as const)
    await fetchNasdaqExtended(ids)
    expect(urls.map((url) => url.split('symbol=').length - 1)).toEqual([20, 5])
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one symbol and reports it, keeping the others', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = pre.data
    const broken = { ...pre, data: [first, { ...first, symbol: 1 }, ...rest] }
    expect(normalizeNasdaqWatchlist(nasdaqWatchlistSchema.parse(broken))).toEqual(
      normalizeNasdaqWatchlist(nasdaqWatchlistSchema.parse(pre)),
    )
    expect(seen).toEqual([
      { source: 'nasdaq', list: 'watchlist', reason: expect.stringContaining('symbol') },
    ])
  })
})
