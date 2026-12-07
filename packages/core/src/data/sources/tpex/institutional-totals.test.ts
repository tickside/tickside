import { describe, expect, it } from 'vitest'

import published from '../../../../tests/fixtures/tpex/insti-summary-20261204.json'
import unpublished from '../../../../tests/fixtures/tpex/insti-summary-unpublished.json'
import { normalizeTpexInstitutionalTotals, tpexSummarySchema } from './institutional-totals'

describe('normalizeTpexInstitutionalTotals (recorded 12/04 and an unpublished 12/08)', () => {
  const totals = normalizeTpexInstitutionalTotals(tpexSummarySchema.parse(published))!

  it('reads the indented sub-rows and the footnoted total', () => {
    expect(totals.date).toBe('2026-12-04')
    expect(totals.foreign.net).toBe(-12_134_710_771)
    expect(totals.trust.net).toBe(2_224_195_351)
    expect(totals.total.net).toBe(-11_091_206_853)
  })

  it('sums to the total without 外資自營商, as the notes say', () => {
    const { foreign, trust, dealerSelf, dealerHedge, total } = totals
    expect(foreign.net + trust.net + dealerSelf.net + dealerHedge.net).toBe(total.net)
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
    expect(() => normalizeTpexInstitutionalTotals(trimmed)).toThrow('missing rows')
  })
})
