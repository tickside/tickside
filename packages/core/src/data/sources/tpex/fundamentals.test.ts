import { afterEach, describe, expect, it } from 'vitest'

import exRightsFixture from '../../../../tests/fixtures/tpex/exright-prepost-partial.json'
import valuationFixture from '../../../../tests/fixtures/tpex/peratio-partial.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import {
  normalizeTpexExRights,
  normalizeTpexValuation,
  tpexExRightsSchema,
  tpexValuationSchema,
} from './fundamentals'

describe('normalizeTpexValuation (partial peratio_analysis, recorded 2026-12-04, data of 12/03)', () => {
  const valuation = normalizeTpexValuation(tpexValuationSchema.parse(valuationFixture))

  it('maps TPEx codes to otc ids', () => {
    expect(valuation['otc:6488']).toEqual({
      pe: 33.9,
      dividendYield: 0.0128,
      pb: 2.18,
      date: '2026-12-03',
    })
  })

  it('treats N/A as missing', () => {
    expect(Object.values(valuation).some((v) => v?.pe === null)).toBe(true)
  })
})

describe('normalizeTpexExRights (partial exright_prepost, recorded 2026-12-04)', () => {
  const events = normalizeTpexExRights(tpexExRightsSchema.parse(exRightsFixture))

  it('reads cash dividends and drops zero placeholders', () => {
    expect(events['otc:6523']).toEqual([
      { date: '2026-11-26', cashDividend: 4, stockDividend: null, subscription: null },
    ])
  })

  it('reads rights offerings, with a price note as unknown', () => {
    expect(events['otc:6160']![0]).toMatchObject({ subscription: { ratio: 0.16060945, price: 10 } })
    expect(events['otc:6596']![0]).toMatchObject({
      subscription: { ratio: 0.13157895, price: null },
    })
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one stock in the valuation table and reports it', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = valuationFixture
    const broken = [first, { ...first, SecuritiesCompanyCode: 1101 }, ...rest]
    expect(normalizeTpexValuation(tpexValuationSchema.parse(broken))).toEqual(
      normalizeTpexValuation(tpexValuationSchema.parse(valuationFixture)),
    )
    expect(seen).toEqual([
      {
        source: 'tpex',
        list: 'tpex_mainboard_peratio_analysis',
        reason: expect.stringContaining('SecuritiesCompanyCode'),
      },
    ])
  })
})
