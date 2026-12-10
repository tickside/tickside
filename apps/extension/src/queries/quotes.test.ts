import { describe, expect, it } from 'vitest'

import { NASDAQ, TAIEX, TX_NEAR } from '@tickside/core/domain/instrument'

import type { Quote } from '@tickside/core/domain/quote'

import { nextQuotes, quoteGroupOf, quoteKeys } from './quotes'

describe('quoteGroupOf', () => {
  it('puts TWSE/TPEx securities and indices in one group and everything else in the other', () => {
    expect(quoteGroupOf('tse:2330')).toBe('tw')
    expect(quoteGroupOf(TAIEX)).toBe('tw')
    expect(quoteGroupOf('otc:6488')).toBe('tw')
    expect(quoteGroupOf(TX_NEAR)).toBe('other')
    expect(quoteGroupOf(NASDAQ)).toBe('other')
  })
})

describe('quoteKeys', () => {
  it('ignores id order so the same set shares one cache entry', () => {
    expect(quoteKeys.list('tw', ['tse:2330', TAIEX])).toEqual(
      quoteKeys.list('tw', [TAIEX, 'tse:2330']),
    )
  })
})

const quote = (price: number | null, time: number): Quote => ({
  id: 'tse:9941',
  name: '裕融',
  price,
  prevClose: 100,
  open: null,
  high: null,
  low: null,
  volume: null,
  limitUp: null,
  limitDown: null,
  bids: [],
  asks: [],
  time,
})

describe('nextQuotes', () => {
  // A thinly traded stock: MIS stamps its snapshot time (10:36), Yahoo its last trade (09:20).
  const misAt1036 = { 'tse:9941': quote(101, Date.parse('2026-12-10T10:36:00+08:00')) }
  const yahooAt0920 = { 'tse:9941': quote(102, Date.parse('2026-12-10T09:20:38+08:00')) }

  it("takes the other source's answer after a switch, even when its time reads older", () => {
    // Regression (review 2026-12-10): back on Yahoo after one MIS fallback, the book stayed on
    // MIS's copy until the stock traded again.
    const kept = nextQuotes(misAt1036, 'mis', { quotes: yahooAt0920, source: 'yahoo' })
    expect(kept['tse:9941']?.price).toBe(102)
  })

  it('keeps the newer quote between two answers of the same source', () => {
    const kept = nextQuotes(misAt1036, 'mis', {
      quotes: { 'tse:9941': quote(99, Date.parse('2026-12-10T10:35:00+08:00')) },
      source: 'mis',
    })
    expect(kept['tse:9941']?.price).toBe(101)
  })

  it('takes the first answer since mounting as it is', () => {
    expect(nextQuotes(misAt1036, undefined, { quotes: yahooAt0920, source: 'yahoo' })).toBe(
      yahooAt0920,
    )
  })
})
