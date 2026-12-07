import { describe, expect, it } from 'vitest'

import latest from '../../../../tests/fixtures/twse/bfi82u-latest.json'
import unpublished from '../../../../tests/fixtures/twse/bfi82u-unpublished.json'
import { institutionalTotalsSchema, normalizeInstitutionalTotals } from './institutional-totals'

describe('normalizeInstitutionalTotals', () => {
  it('reads every group in NT$ for the trading day TWSE reports (recorded 2026-12-04)', () => {
    const totals = normalizeInstitutionalTotals(institutionalTotalsSchema.parse(latest))
    expect(totals?.date).toBe('2026-12-04')
    expect(totals?.foreign).toEqual({
      buy: 326_602_340_193,
      sell: 367_820_699_432,
      net: -41_218_359_239,
    })
    expect(totals?.trust.net).toBe(7_405_251_221)
    expect(totals?.dealerSelf.net).toBe(-2_745_860_765)
    expect(totals?.dealerHedge.net).toBe(-2_175_417_321)
    expect(totals?.total.net).toBe(-38_734_386_104)
  })

  it('sums to the reported total, so no row is read into the wrong group', () => {
    const t = normalizeInstitutionalTotals(institutionalTotalsSchema.parse(latest))!
    const parts = [t.foreign, t.foreignDealer, t.trust, t.dealerSelf, t.dealerHedge]
    expect(parts.reduce((sum, flow) => sum + flow.net, 0)).toBe(t.total.net)
  })

  it('returns null for a date TWSE has nothing for (today before publication)', () => {
    expect(normalizeInstitutionalTotals(institutionalTotalsSchema.parse(unpublished))).toBeNull()
  })

  it('fails loudly when a group row disappears', () => {
    const response = institutionalTotalsSchema.parse(latest)
    const trimmed = { ...response, data: response.data?.filter(([name]) => name !== '投信') }
    expect(() => normalizeInstitutionalTotals(trimmed)).toThrow('trust')
  })
})
