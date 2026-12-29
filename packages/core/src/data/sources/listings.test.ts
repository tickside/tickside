import { expect, it } from 'vitest'

import tpex from '../../../tests/fixtures/tpex/listings-partial.json'
import twse from '../../../tests/fixtures/twse/listings-partial.json'
import { normalizeTpexListings, tpexListingsSchema } from './tpex/listings'
import { normalizeTwseListings, twseListingsSchema } from './twse/listings'

// Recorded 2026-12-28.
it('says since when each common stock is on its exchange', () => {
  const listed = normalizeTwseListings(twseListingsSchema.parse(twse))
  expect(listed).toContainEqual({
    id: 'tse:2330',
    venue: 'tse',
    code: '2330',
    since: '1994-09-05',
    shares: 25_932_364_970,
    capital: 259_323_649_700,
  })
  // Moved over from TPEx in July.
  expect(listed.find(({ code }) => code === '5236')?.since).toBe('2026-07-16')
  expect(twse.some(({ 公司代號: code }) => code === '9105')).toBe(true)
  expect(listed.some(({ code }) => code === '9105')).toBe(false)
  const otc = normalizeTpexListings(tpexListingsSchema.parse(tpex))
  expect(otc).toContainEqual({
    id: 'otc:7801',
    venue: 'otc',
    code: '7801',
    since: '2026-12-18',
    shares: 20_800_000,
    capital: 208_000_000,
  })
  // The dates alone are what the market's history cannot do without.
  const dates = tpex.map(({ SecuritiesCompanyCode, DateOfListing }) => ({
    SecuritiesCompanyCode,
    DateOfListing,
  }))
  expect(normalizeTpexListings(tpexListingsSchema.parse(dates))).toHaveLength(otc.length)
})
