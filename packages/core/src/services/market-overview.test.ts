import { afterEach, describe, expect, it, vi } from 'vitest'

import misFixture from '../../tests/fixtures/mis/stock-info.json'
import institutional from '../../tests/fixtures/taifex/institutional-futures.json'
import totals from '../../tests/fixtures/twse/bfi82u-latest.json'
import extras from '../../tests/fixtures/yahoo/stock-list-extras.json'
import screener from '../../tests/fixtures/yahoo/screener-high240.json'
import yahooQuotes from '../../tests/fixtures/yahoo/stock-list.json'
import { fetchMarketOverview } from './market-overview'

afterEach(() => vi.unstubAllGlobals())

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

const ROW = {
  PutVolume: '1',
  CallVolume: '1',
  'PutCallVolumeRatio%': '100',
  PutOI: '1',
  CallOI: '1',
}
