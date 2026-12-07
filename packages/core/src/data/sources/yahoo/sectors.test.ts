import { describe, expect, it } from 'vitest'

import { SECTORS } from '../../../domain/sectors'

import cement from '../../../../tests/fixtures/yahoo/class-quotes-cement.json'
import sectorQuotes from '../../../../tests/fixtures/yahoo/stock-list-sectors.json'
import {
  classQuotesSchema,
  normalizeClassQuotes,
  normalizeSectorQuotes,
  sectorQuoteSchema,
} from './sectors'

describe('normalizeSectorQuotes (all sector indices, recorded 2026-12-04 13:24 Taipei)', () => {
  const quotes = normalizeSectorQuotes(sectorQuoteSchema.parse(sectorQuotes))

  it('answers for every sector in the table, keyed by the canonical symbol', () => {
    expect(SECTORS.filter((sector) => !quotes[sector.symbol])).toEqual([])
  })

  it('reads index level, previous close and turnover', () => {
    expect(quotes['SEC.TW']).toMatchObject({
      price: 1409.15,
      prevClose: 1444.45,
      turnover: 248_036e6,
      time: Date.parse('2026-12-04T05:23:50Z'),
    })
  })
})

describe('normalizeClassQuotes (cement constituents, recorded 2026-12-04)', () => {
  const quotes = normalizeClassQuotes(classQuotesSchema.parse(cement).list)

  it('turns every listed constituent into a quote with a tse id', () => {
    expect(quotes).toHaveLength(8)
    expect(quotes.every((q) => q.id.startsWith('tse:'))).toBe(true)
    expect(quotes.find((q) => q.id === 'tse:1101')).toMatchObject({ name: '台泥' })
  })
})
