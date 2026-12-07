import { describe, expect, it } from 'vitest'

import y2004 from '../../../../tests/fixtures/twse/bfi82u-20040407.json'
import y2010 from '../../../../tests/fixtures/twse/bfi82u-20100304.json'
import y2015 from '../../../../tests/fixtures/twse/bfi82u-20150105.json'
import latest from '../../../../tests/fixtures/twse/bfi82u-latest.json'
import month from '../../../../tests/fixtures/twse/bfi82u-month-202611.json'
import unpublished from '../../../../tests/fixtures/twse/bfi82u-unpublished.json'
import week from '../../../../tests/fixtures/twse/bfi82u-week-20261130.json'
import {
  institutionalTotalsSchema,
  normalizeInstitutionalSpan,
  normalizeInstitutionalTotals,
} from './institutional-totals'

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
    expect(totals?.dealerSelf?.net).toBe(-2_745_860_765)
    expect(totals?.dealerHedge?.net).toBe(-2_175_417_321)
    expect(totals?.dealer.net).toBe(-2_745_860_765 - 2_175_417_321)
    expect(totals?.foreignDealer?.net).toBe(0)
    expect(totals?.total.net).toBe(-38_734_386_104)
  })

  it('sums to the reported total without 外資自營商, which TWSE already counts under 自營商', () => {
    const t = normalizeInstitutionalTotals(institutionalTotalsSchema.parse(latest))!
    const parts = [t.foreign, t.trust, t.dealer]
    expect(parts.reduce((sum, flow) => sum + flow.net, 0)).toBe(t.total.net)
    // The response says so itself; if this note goes away the rule needs rechecking.
    expect(JSON.stringify(latest)).toContain('外資自營商買賣金額已計入自營商買賣金額')
  })

  it('rejects an amount that is not a number instead of reading it as 0 or NaN', () => {
    const response = institutionalTotalsSchema.parse(latest)
    const broken = {
      ...response,
      data: response.data?.map((row) =>
        row[0] === '投信' ? ['投信', '', '-', row[3] ?? ''] : row,
      ),
    }
    expect(() => normalizeInstitutionalTotals(broken)).toThrow('not a number')
  })

  it('returns null for a date TWSE has nothing for (today before publication)', () => {
    expect(normalizeInstitutionalTotals(institutionalTotalsSchema.parse(unpublished))).toBeNull()
  })

  it('fails loudly when a group row disappears', () => {
    const response = institutionalTotalsSchema.parse(latest)
    const trimmed = { ...response, data: response.data?.filter(([name]) => name !== '投信') }
    expect(() => normalizeInstitutionalTotals(trimmed)).toThrow('missing: trust')
  })
})

const read = (response: unknown) =>
  normalizeInstitutionalTotals(institutionalTotalsSchema.parse(response))!

describe('older BFI82U formats (recorded 2004, 2010, 2015)', () => {
  it('reads 外資 and a single 自營商 row from 2004, with no finer rows', () => {
    const t = read(y2004)
    expect(t.date).toBe('2004-04-07')
    expect(t).toMatchObject({ dealerSelf: null, dealerHedge: null, foreignDealer: null })
    expect(t.foreign.net + t.trust.net + t.dealer.net).toBe(t.total.net)
  })

  it('reads 外資及陸資 from 2010', () => {
    const t = read(y2010)
    expect(t.foreign.net).toBe(-4_041_991_215)
    expect(t.dealer.net).toBe(-718_629_618)
    expect(t.total.net).toBe(-4_038_996_598)
  })

  it('sums the split dealer rows of 2015, before 外資自營商 was reported apart', () => {
    const t = read(y2015)
    expect(t.dealer.net).toBe(t.dealerSelf!.net + t.dealerHedge!.net)
    expect(t.foreignDealer).toBeNull()
    expect(t.foreign.net + t.trust.net + t.dealer.net).toBe(t.total.net)
  })
})

describe('normalizeInstitutionalSpan (recorded week and month)', () => {
  it('reads the span from the title', () => {
    const w = normalizeInstitutionalSpan(institutionalTotalsSchema.parse(week), 'w')!
    expect(w).toMatchObject({ period: 'w', from: '2026-11-30', to: '2026-12-04' })
    expect(w.total.net).toBe(91_286_273_349)
    const m = normalizeInstitutionalSpan(institutionalTotalsSchema.parse(month), 'm')!
    expect(m).toMatchObject({ period: 'm', from: '2026-11-01', to: '2026-11-30' })
    expect(m.foreign.net).toBe(-1_087_379_991_574)
    expect(m.foreign.net + m.trust.net + m.dealer.net).toBe(m.total.net)
  })
})
