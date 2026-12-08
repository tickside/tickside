import { describe, expect, it } from 'vitest'

import type { EtfNav } from '../domain/etf'
import { isEtf } from '../domain/instrument'

import { navPremium } from './quote-metrics'

const taipei = (iso: string) => new Date(`${iso}+08:00`).getTime()
// 0050 on 2026-12-08 (data-sources §1.2): the issuer compared 91.30 with 91.23, +0.08 %.
const nav: EtfNav = {
  estimatedNav: 91.23,
  price: 91.3,
  premium: 0.0008,
  prevNav: 91.31,
  units: null,
  unitsChange: null,
  time: taipei('2026-12-08T13:30:45'),
}

describe('isEtf', () => {
  it('takes listed and OTC codes starting with 00, not stocks or indices', () => {
    expect(isEtf('tse:0050')).toBe(true)
    expect(isEtf('tse:006208')).toBe(true)
    expect(isEtf('otc:00679B')).toBe(true)
    expect(isEtf('tse:2330')).toBe(false)
    expect(isEtf('tse:t00')).toBe(false)
    expect(isEtf('us:QQQ')).toBe(false)
  })
})

describe('navPremium', () => {
  it('uses the live price against the same day’s estimate', () => {
    const premium = navPremium(nav, { price: 92, time: taipei('2026-12-08T13:25:00') })
    expect(premium.live).toBe(true)
    expect(premium.value).toBeCloseTo(92 / 91.23 - 1, 10)
  })

  it('falls back to the issuer’s figure when the estimate is from another day', () => {
    // The next morning's first trade against yesterday's estimate would mix two days.
    const premium = navPremium(nav, { price: 92, time: taipei('2026-12-09T09:01:00') })
    expect(premium).toEqual({ value: 0.0008, live: false })
  })

  it('compares Taipei days, not UTC ones', () => {
    // Estimate at Taipei 12/9 07:30 (12/8 23:30 UTC), trade at Taipei 12/8 13:30: the same UTC
    // day, different Taipei days.
    const morning = { ...nav, time: taipei('2026-12-09T07:30:00') }
    expect(navPremium(morning, { price: 92, time: taipei('2026-12-08T13:30:00') }).live).toBe(false)
    // Trade at Taipei 12/9 08:30 (12/9 00:30 UTC) against the 07:30 estimate: same Taipei day,
    // different UTC days.
    expect(navPremium(morning, { price: 92, time: taipei('2026-12-09T08:30:00') }).live).toBe(true)
  })

  it('falls back to the issuer’s figure without a price', () => {
    expect(navPremium(nav, { price: null, time: taipei('2026-12-08T09:00:00') })).toEqual({
      value: 0.0008,
      live: false,
    })
    expect(navPremium(nav)).toEqual({ value: 0.0008, live: false })
  })
})
