import { describe, expect, it } from 'vitest'

import partial from '../../../../tests/fixtures/tpex/insti-summary-20180108-partial.json'
import published from '../../../../tests/fixtures/tpex/insti-summary-20261204.json'
import month from '../../../../tests/fixtures/tpex/insti-summary-month-202611.json'
import unpublished from '../../../../tests/fixtures/tpex/insti-summary-unpublished.json'
import week from '../../../../tests/fixtures/tpex/insti-summary-week-20261130.json'
import {
  normalizeTpexInstitutionalSpan,
  normalizeTpexInstitutionalTotals,
  tpexSummarySchema,
} from './institutional-totals'

describe('normalizeTpexInstitutionalTotals (recorded 12/04 and an unpublished 12/08)', () => {
  const totals = normalizeTpexInstitutionalTotals(tpexSummarySchema.parse(published))!

  it('reads the indented sub-rows and the footnoted total', () => {
    expect(totals.date).toBe('2026-12-04')
    expect(totals.foreign.net).toBe(-12_134_710_771)
    expect(totals.trust.net).toBe(2_224_195_351)
    expect(totals.total.net).toBe(-11_091_206_853)
  })

  it('sums to the total without 外資自營商, as the notes say', () => {
    const { foreign, trust, dealer, dealerSelf, dealerHedge, total } = totals
    expect(foreign.net + trust.net + dealer.net).toBe(total.net)
    // 自營商合計 is the two dealer rows.
    expect(dealer.net).toBe(dealerSelf!.net + dealerHedge!.net)
    expect(JSON.stringify(published)).toContain('外資自營商買賣金額已計入自營商買賣金額')
  })

  it('returns null for a day TPEx has no rows for', () => {
    expect(normalizeTpexInstitutionalTotals(tpexSummarySchema.parse(unpublished))).toBeNull()
  })

  it('fails loudly when a group row disappears', () => {
    const response = tpexSummarySchema.parse(published)
    const table = response.tables[0]!
    const trimmed = {
      ...response,
      tables: [{ ...table, data: table.data.filter(([name]) => name !== '投信') }],
    }
    expect(() => normalizeTpexInstitutionalTotals(trimmed)).toThrow('missing: trust')
  })

  it('refuses an early 2018 report that lacks the foreign rows instead of reading zero', () => {
    // 2018-01-08 lists only 投信 and 自營商 (data-sources §12).
    expect(() => normalizeTpexInstitutionalTotals(tpexSummarySchema.parse(partial))).toThrow(
      'foreign, total',
    )
  })
})

describe('normalizeTpexInstitutionalSpan (recorded weekly and monthly sums)', () => {
  it('reads the span from the subtitle', () => {
    const w = normalizeTpexInstitutionalSpan(tpexSummarySchema.parse(week), 'w')!
    expect(w).toMatchObject({ period: 'w', from: '2026-11-30', to: '2026-12-04' })
    expect(w.total.net).toBe(23_599_234_965)
    const m = normalizeTpexInstitutionalSpan(tpexSummarySchema.parse(month), 'm')!
    expect(m).toMatchObject({ period: 'm', from: '2026-11-01', to: '2026-11-30' })
    expect(m.foreign.net + m.trust.net + m.dealer.net).toBe(m.total.net)
    expect(m.total.net).toBe(-5_344_716_517)
  })
})
