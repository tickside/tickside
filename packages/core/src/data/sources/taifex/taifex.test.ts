import { describe, expect, it } from 'vitest'

import institutional from '../../../../tests/fixtures/taifex/institutional-futures.json'
import ratios from '../../../../tests/fixtures/taifex/put-call-ratio.json'
import { institutionalFuturesSchema, normalizeInstitutionalFutures } from './institutional-futures'
import { normalizePutCallRatio, putCallRatioSchema } from './put-call-ratio'

describe('normalizePutCallRatio (recorded 2026-12-07)', () => {
  const series = normalizePutCallRatio(putCallRatioSchema.parse(ratios))

  it('orders the days oldest first and converts percent to ratios', () => {
    expect(series).toHaveLength(23)
    expect(series.at(-1)).toEqual({
      date: '2026-12-04',
      putVolume: 410_297,
      callVolume: 414_267,
      volumeRatio: 0.9904,
      putOpenInterest: 48_919,
      callOpenInterest: 84_482,
      openInterestRatio: 0.579,
    })
    expect(series[0]!.date < series.at(-1)!.date).toBe(true)
  })
})

describe('normalizeInstitutionalFutures (recorded 2026-12-07)', () => {
  const contracts = normalizeInstitutionalFutures(institutionalFuturesSchema.parse(institutional))

  it('groups TX positions by investor, in contracts and NT$', () => {
    const tx = contracts['臺股期貨']
    expect(tx?.date).toBe('2026-12-04')
    expect(tx?.foreign).toEqual({
      tradedNet: 3116,
      openLong: 7311,
      openShort: 110_897,
      openNet: -103_586,
      openNetValue: -842_852_908_000,
    })
    expect(tx?.trust.openNet).toBe(101_523)
    expect(tx?.dealer.openNet).toBe(-1966)
  })

  it('keeps each contract separate', () => {
    expect(contracts['小型臺指期貨']?.foreign.openNet).not.toBe(
      contracts['臺股期貨']?.foreign.openNet,
    )
    expect(Object.keys(contracts).length).toBeGreaterThan(10)
  })
})
