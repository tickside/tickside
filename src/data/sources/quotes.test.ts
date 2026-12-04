import { afterEach, describe, expect, it, vi } from 'vitest'

import misFixture from '../../../tests/fixtures/mis/stock-info.json'
import { fetchQuotes, quoteSourceOf } from './quotes'

afterEach(() => vi.unstubAllGlobals())

describe('quoteSourceOf', () => {
  it('routes Taiwan securities to MIS and the rest to Yahoo', () => {
    expect(quoteSourceOf('tse:2330')).toBe('mis')
    expect(quoteSourceOf('otc:6488')).toBe('mis')
    expect(quoteSourceOf('fut:WTX&')).toBe('yahoo')
    expect(quoteSourceOf('us:NVDA')).toBe('yahoo')
  })
})

describe('fetchQuotes', () => {
  it('keeps the quotes of a source that answered when the other one fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.includes('mis.twse')
          ? Promise.resolve(new Response(JSON.stringify(misFixture)))
          : Promise.resolve(new Response('nope', { status: 503 })),
      ),
    )
    const quotes = await fetchQuotes(['tse:2330', 'us:NVDA'])
    expect(quotes['tse:2330']?.price).toEqual(expect.any(Number))
    expect(quotes['us:NVDA']).toBeUndefined()
  })
})
