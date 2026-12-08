import { describe, expect, it } from 'vitest'

import mxfDay from '../../../../tests/fixtures/taifex/mis-quote-list-mxf-day.json'
import txfDay from '../../../../tests/fixtures/taifex/mis-quote-list-txf-day.json'
import txfNight from '../../../../tests/fixtures/taifex/mis-quote-list-txf-night.json'
import { hasTaifexQuote, normalizeTaifexQuoteList, taifexQuoteListSchema } from './mis-quotes'

describe('normalizeTaifexQuoteList (recorded 2026-12-08 ~16:50 Taipei)', () => {
  it("reads the day session's last trade for the near and next months", () => {
    const quotes = normalizeTaifexQuoteList(
      taifexQuoteListSchema.parse(txfDay),
      ['fut:WTX&', 'fut:WTX@'],
      'day',
    )
    expect(quotes['fut:WTX&']).toMatchObject({
      price: 39_069,
      prevClose: 38_911,
      open: 38_800,
      high: 39_267,
      low: 38_337,
      volume: 98_886,
      bids: [{ price: 39_068, size: expect.any(Number) }],
      time: Date.parse('2026-12-08T13:44:59+08:00'),
    })
    expect(quotes['fut:WTX@']).toMatchObject({ price: 39_181, prevClose: 39_015, volume: 419 })
  })

  it('skips the spot row and weekly contracts: 小台近一 is MXFL6, not the weekly MX2L6', () => {
    const quotes = normalizeTaifexQuoteList(
      taifexQuoteListSchema.parse(mxfDay),
      ['fut:WMT&'],
      'day',
    )
    expect(quotes['fut:WMT&']).toMatchObject({ price: 39_071, limitUp: 42_802, limitDown: 35_020 })
  })

  it("reads the night session against the day's settlement", () => {
    const quotes = normalizeTaifexQuoteList(
      taifexQuoteListSchema.parse(txfNight),
      ['fut:WTX&'],
      'night',
    )
    expect(quotes['fut:WTX&']).toMatchObject({
      price: 39_025,
      prevClose: 39_043,
      time: Date.parse('2026-12-08T16:51:45+08:00'),
    })
  })

  it('dates a night trade after midnight on the next day', () => {
    const parsed = taifexQuoteListSchema.parse(txfNight)
    const list = parsed.RtData.QuoteList.map((row) => ({ ...row, CTime: '010203' }))
    const quotes = normalizeTaifexQuoteList(
      { ...parsed, RtData: { QuoteList: list } },
      ['fut:WTX&'],
      'night',
    )
    expect(quotes['fut:WTX&']!.time).toBe(Date.parse('2026-12-09T01:02:03+08:00'))
  })

  it('has no price for a contract without a trade', () => {
    const parsed = taifexQuoteListSchema.parse(txfNight)
    const list = parsed.RtData.QuoteList.map((row) => ({ ...row, CLastPrice: '' }))
    const quotes = normalizeTaifexQuoteList(
      { ...parsed, RtData: { QuoteList: list } },
      ['fut:WTX&'],
      'night',
    )
    expect(quotes['fut:WTX&']).toMatchObject({ price: null, prevClose: 39_043 })
  })
})

describe('hasTaifexQuote', () => {
  it('covers the continuous near and next months of known products only', () => {
    expect(hasTaifexQuote('fut:WTX&')).toBe(true)
    expect(hasTaifexQuote('fut:WGT@')).toBe(true)
    expect(hasTaifexQuote('fut:ZZZ&')).toBe(false)
    expect(hasTaifexQuote('tse:2330')).toBe(false)
  })
})
