import { afterEach, describe, expect, it } from 'vitest'

import exRightsFixture from '../../../../tests/fixtures/twse/twt48u-all-partial.json'
import valuationFixture from '../../../../tests/fixtures/twse/bwibbu-all-partial.json'
import { setSkippedRowObserver, type SkippedRow } from '../../http/skipped-rows'
import {
  normalizeTwseExRights,
  normalizeTwseValuation,
  twseExRightsSchema,
  twseValuationSchema,
} from './fundamentals'

describe('normalizeTwseValuation (partial BWIBBU_ALL, recorded 2026-12-04, data of 12/03)', () => {
  const valuation = normalizeTwseValuation(twseValuationSchema.parse(valuationFixture))

  it('converts ROC dates and percent yields', () => {
    expect(valuation['tse:2330']).toEqual({
      pe: 23.56,
      dividendYield: 0.0095,
      pb: 8.58,
      date: '2026-12-03',
    })
  })

  it('keeps stocks with blank cells, with those values missing', () => {
    const blanks = Object.values(valuation).filter((v) => v?.pe === null)
    expect(blanks.length).toBeGreaterThan(0)
    expect(blanks.every((v) => v!.date === '2026-12-03')).toBe(true)
  })
})

describe('normalizeTwseExRights (partial TWT48U_ALL, recorded 2026-12-04)', () => {
  const events = normalizeTwseExRights(twseExRightsSchema.parse(exRightsFixture))

  it('reads cash dividends, and leaves undecided amounts null', () => {
    expect(events['tse:1707']).toEqual([
      { date: '2026-12-30', cashDividend: 1.9, stockDividend: null, subscription: null },
    ])
    expect(events['tse:00401A']![0]!.cashDividend).toBeNull()
  })

  it('reads stock dividends and rights offerings', () => {
    expect(events['tse:2236']![0]).toMatchObject({
      cashDividend: 0.386678,
      stockDividend: 0.02416742,
    })
    expect(events['tse:2345']![0]).toMatchObject({
      cashDividend: null,
      subscription: { ratio: 0.01782156, price: 1217 },
    })
  })
})

describe('a row it cannot read (ADR 0022)', () => {
  afterEach(() => setSkippedRowObserver(null))

  it('leaves out that one stock in the valuation table and reports it', () => {
    const seen: SkippedRow[] = []
    setSkippedRowObserver((row) => seen.push(row))
    const [first, ...rest] = valuationFixture
    const broken = [first, { ...first, Code: 1101 }, ...rest]
    expect(normalizeTwseValuation(twseValuationSchema.parse(broken))).toEqual(
      normalizeTwseValuation(twseValuationSchema.parse(valuationFixture)),
    )
    expect(seen).toEqual([
      { source: 'twse', list: 'BWIBBU_ALL', reason: expect.stringContaining('Code') },
    ])
  })
})
