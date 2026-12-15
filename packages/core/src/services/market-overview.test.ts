import { afterEach, describe, expect, it, vi } from 'vitest'

import type * as RateLimiter from '../data/http/rate-limiter'

import misFixture from '../../tests/fixtures/mis/stock-info.json'
import institutional from '../../tests/fixtures/taifex/institutional-futures.json'
import totals from '../../tests/fixtures/twse/bfi82u-latest.json'
import extras from '../../tests/fixtures/yahoo/stock-list-extras.json'
import screener from '../../tests/fixtures/yahoo/screener-high240.json'
import maUp from '../../tests/fixtures/yahoo/screener-ma20-up.json'
import yahooQuotes from '../../tests/fixtures/yahoo/stock-list.json'
import { fetchMaBreadth, fetchMarketOverview, maBreadthDate } from './market-overview'

// The overview makes 13 Yahoo requests, past the 12-per-5-s window: every test would wait it out.
vi.mock('../data/http/rate-limiter', async (importOriginal) => {
  const original = await importOriginal<typeof RateLimiter>()
  return {
    ...original,
    createRateLimiter: () => original.createRateLimiter({ limit: 1000, windowMs: 1000 }),
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))

function stubUpstream(putCall: () => Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('mis.twse')) return json(misFixture)
      // Extras ask for `fields=avgPrice;`, quotes for `fields=avgPrice%2Corderbook;`.
      if (url.includes('fetchScreenerResult')) return json(screener)
      if (url.includes('fields=avgPrice;')) return json(extras)
      if (url.includes('yahoo')) return json(yahooQuotes)
      if (url.includes('BFI82U')) return json(totals)
      if (url.includes('PutCallRatio')) return putCall()
      if (url.includes('taifex')) return json(institutional)
      throw new Error(`unexpected request ${url}`)
    }),
  )
}

describe('fetchMarketOverview', () => {
  it('keeps every other part when one post-close source fails', async () => {
    stubUpstream(() => Promise.resolve(new Response('maintenance', { status: 503 })))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-11T12:20:00+08:00'))
    const overview = await fetchMarketOverview()

    expect(overview.putCall).toEqual({ ok: false, reason: '[taifex] http: HTTP 503' })
    expect(overview.quotes.quotes['tse:t00']?.price).toEqual(expect.any(Number))
    expect(overview.quotes.quotes['fut:WTX&']?.price).toEqual(expect.any(Number))
    expect(overview.institutional).toMatchObject({ ok: true, value: { date: '2026-12-04' } })
    expect(overview.futuresInstitutional).toMatchObject({
      ok: true,
      value: { contract: '臺股期貨', foreign: { openNet: -103_586 } },
    })
    expect(overview.stats.ok).toBe(true)
    expect(overview.highsLows).toMatchObject({ ok: true, value: { high240: 11, low240: 11 } })
    // Fetched on Friday 12/11 in the session: Thursday's close.
    expect(overview.maBreadth).toMatchObject({ ok: true, value: { date: '2026-12-10' } })
  })

  it('dates the moving-average counts with the holidays it is given', async () => {
    stubUpstream(() => json([]))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-11T12:20:00+08:00'))
    const { maBreadth } = await fetchMarketOverview({ holidays: new Set(['2026-12-10']) })
    expect(maBreadth).toMatchObject({ ok: true, value: { date: '2026-12-09' } })
  })

  it('takes the latest put/call day', async () => {
    stubUpstream(() =>
      json([
        // TAIFEX lists the newest day first.
        { ...ROW, Date: '20261204', 'PutCallOIRatio%': '57.90' },
        { ...ROW, Date: '20261203', 'PutCallOIRatio%': '60.00' },
      ]),
    )
    const { putCall } = await fetchMarketOverview()
    expect(putCall).toMatchObject({
      ok: true,
      value: { date: '2026-12-04', openInterestRatio: 0.579 },
    })
  })
})

const at = (iso: string) => new Date(`${iso}+08:00`)

describe('fetchMaBreadth', () => {
  // Each criterion answers its own count, so a swapped id or period shows up as a wrong number.
  const COUNTS: Record<string, number> = {
    'priceMaUp/price5MaResult': 381,
    'priceMaDown/price5MaResult': 1590,
    'priceMaUp/price20MaResult': 537,
    'priceMaDown/price20MaResult': 1455,
    'priceMaUp/price60MaResult': 227,
    'priceMaDown/price60MaResult': 1770,
  }
  function stubScreener(fields: unknown = maUp.screenerResultFields) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const encoded = /criteria=([^;]+)/.exec(url)?.[1] ?? ''
        const criterion = JSON.parse(JSON.parse(decodeURIComponent(encoded))).criteria[0]
        const key = `${criterion.id}/${criterion.values[0]}`
        if (!(key in COUNTS)) throw new Error(`unexpected criterion ${key}`)
        return json({
          ...maUp,
          screenerResultQuotesTotal: COUNTS[key],
          // A stale stamp, as Yahoo keeps one through a whole session (12-15 showed 12/14 12:56).
          screenerResultDataTime:
            key === 'priceMaUp/price5MaResult' ? '2026/12/11 12:56' : '2026/12/14 13:30',
          screenerResultFields: fields,
        })
      }),
    )
  }
  const holidays = new Set(['2026-12-25'])

  it('pairs each line with its above and below counts and dates them by the fetch', async () => {
    stubScreener()
    const breadth = await fetchMaBreadth({ holidays, now: at('2026-12-14T13:00:00') })
    expect(breadth.lines).toEqual([
      { period: 5, above: 381, below: 1590 },
      { period: 20, above: 537, below: 1455 },
      { period: 60, above: 227, below: 1770 },
    ])
    // Monday in the session compares Friday 12/11's close, whatever the result stamps say.
    expect(breadth.date).toBe('2026-12-11')
    expect(breadth.dateConfirmed).toBe(true)
    expect(breadth.time).toBe(Date.parse('2026-12-11T12:56:00+08:00'))
  })

  async function confirmed(
    iso: string,
    options: { calendar?: Set<string> | null; fields?: unknown } = {},
  ) {
    stubScreener('fields' in options ? options.fields : maUp.screenerResultFields)
    const calendar = options.calendar === undefined ? holidays : (options.calendar ?? undefined)
    return (await fetchMaBreadth({ holidays: calendar, now: at(iso) })).dateConfirmed
  }

  it('confirms the date only when fetched in the session hours the counts hold still', async () => {
    expect(await confirmed('2026-12-15T09:00:00')).toBe(true)
    expect(await confirmed('2026-12-15T14:30:00')).toBe(true)
    // From about 15:00 Yahoo moves to the day's own close, keeping the old result times.
    expect(await confirmed('2026-12-15T15:20:00')).toBe(false)
    expect(await confirmed('2026-12-15T23:00:00')).toBe(false)
    expect(await confirmed('2026-12-15T08:00:00')).toBe(false)
    // A closed day, or no calendar to know it by.
    expect(await confirmed('2026-12-12T11:00:00')).toBe(false)
    expect(await confirmed('2026-12-15T11:00:00', { calendar: null })).toBe(false)
    // The criteria no longer say they compare the previous close.
    expect(await confirmed('2026-12-15T11:00:00', { fields: { price1D: '股價' } })).toBe(false)
  })
})

describe('maBreadthDate', () => {
  it('is the session before today, until the counts have moved to today’s close at 22:00', () => {
    expect(maBreadthDate(at('2026-12-15T09:30:00'))).toBe('2026-12-14')
    expect(maBreadthDate(at('2026-12-15T21:59:00'))).toBe('2026-12-14')
    expect(maBreadthDate(at('2026-12-15T22:00:00'))).toBe('2026-12-15')
    // After midnight, before the open: the session that closed the day before.
    expect(maBreadthDate(at('2026-12-16T00:30:00'))).toBe('2026-12-15')
  })

  it('skips weekends and holidays back to the last session', () => {
    expect(maBreadthDate(at('2026-12-14T08:00:00'))).toBe('2026-12-11')
    expect(maBreadthDate(at('2026-12-13T23:00:00'))).toBe('2026-12-11')
    const holiday = new Set(['2026-12-14'])
    expect(maBreadthDate(at('2026-12-15T09:30:00'), holiday)).toBe('2026-12-11')
    // A holiday evening does not turn to that day.
    expect(maBreadthDate(at('2026-12-14T23:00:00'), holiday)).toBe('2026-12-11')
  })
})

const ROW = {
  PutVolume: '1',
  CallVolume: '1',
  'PutCallVolumeRatio%': '100',
  PutOI: '1',
  CallOI: '1',
}
