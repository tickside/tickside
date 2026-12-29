import { describe, expect, it } from 'vitest'

import tpex from '../../../tests/fixtures/tpex/company-reports-partial.json'
import tpexClosed from '../../../tests/fixtures/tpex/pe-day-closed.json'
import tpexShares from '../../../tests/fixtures/tpex/otc-20261221-partial.json'
import tpexDay from '../../../tests/fixtures/tpex/pe-day-20251229-partial.json'
import twseClosed from '../../../tests/fixtures/twse/bwibbu-d-closed.json'
import twseShares from '../../../tests/fixtures/twse/mi-qfiis-20261228-partial.json'
import twseDay from '../../../tests/fixtures/twse/bwibbu-d-20251229-partial.json'
import twse from '../../../tests/fixtures/twse/company-reports-partial.json'
import { SourceError } from '../http/errors'
import { balanceSchema, epsSchema, marginsSchema, normalizeReports } from './company-reports'
import { normalizeShares, sharesSchema } from './shares-table'
import { normalizeTpexValuationDay, tpexValuationDaySchema } from './tpex/fundamentals'
import { normalizeTwseValuationDay, twseValuationDaySchema } from './twse/fundamentals'

const at = { source: 'test', list: 'test' }
const read = (
  venue: 'tse' | 'otc',
  { eps, margins, ci, bd, mim }: Record<'eps' | 'margins' | 'ci' | 'bd' | 'mim', unknown>,
) =>
  normalizeReports(venue, {
    eps: epsSchema(at).parse(eps),
    margins: marginsSchema(at).parse(margins),
    balances: [ci, bd, mim].flatMap((table) => balanceSchema(at).parse(table)),
  })

// Recorded 2026-12-29: the third quarter of 2026.
describe('company reports (partial)', () => {
  const listed = read('tse', twse)
  const of = (rows: typeof listed, code: string) => rows.find(({ id }) => id.endsWith(code))

  it('puts the three tables of a company together', () => {
    expect(of(listed, '2330')).toEqual({
      id: 'tse:2330',
      quarter: '2026-Q3',
      eps: 78.75,
      grossMargin: expect.closeTo(0.6679, 6),
      operatingMargin: expect.closeTo(0.5905, 6),
      netMargin: expect.closeTo(0.524, 6),
      debtRatio: expect.closeTo(3_009_660_084 / 10_052_887_514, 9),
      currentRatio: expect.closeTo(5_084_925_495 / 1_967_745_043, 9),
    })
    // A loss, all the way down.
    expect(of(listed, '1213')).toMatchObject({ eps: -0.86, grossMargin: expect.closeTo(-0.0227) })
  })

  it('has no margins of a bank, nor calls its deposits debt', () => {
    expect(of(listed, '2880')).toMatchObject({
      eps: 1.88,
      grossMargin: null,
      debtRatio: null,
      currentRatio: null,
    })
  })

  it('reads the kinds of company whose tables name their columns otherwise', () => {
    // 異業 says 資產總額, a broker of 上櫃 公司代號 where the rest says SecuritiesCompanyCode.
    expect(of(listed, '2207')?.debtRatio).toBeCloseTo(424_543_141 / 561_032_852, 9)
    const otc = read('otc', tpex)
    expect(of(otc, '6016')?.debtRatio).toBeGreaterThan(0)
    expect(of(otc, '6488')).toMatchObject({ eps: 15, quarter: '2026-Q3' })
    expect(of(otc, '6488')?.grossMargin).toBeGreaterThan(0)
  })

  it('does not mix quarters while the tables are not all as far', () => {
    const behind = { ...twse, ci: twse.ci.map((row) => ({ ...row, 季別: '2' })) }
    expect(of(read('tse', behind), '2330')).toMatchObject({ eps: 78.75, debtRatio: null })
  })

  it('fails when a table no longer has what it is read for', () => {
    expect(() => marginsSchema(at).parse([{ 公司代號: '2330', 毛利: '1' }])).toThrow('no margins')
    expect(() => epsSchema(at).parse([{ 公司代號: '2330' }])).toThrow('no EPS')
    // None dated is not the same as none published.
    const undated = twse.eps.map(({ 年度: 民國年, ...row }) => ({ ...row, 民國年 }))
    expect(() => epsSchema(at).parse(undated)).toThrow('no company or quarter')
  })
})

describe('valuations of a day (partial, 2025-12-29)', () => {
  const day = '2025-12-29'
  const listed = normalizeTwseValuationDay(twseValuationDaySchema.parse(twseDay), day)!
  const otc = normalizeTpexValuationDay(tpexValuationDaySchema.parse(tpexDay), day)!

  it('reads both exchanges’ tables, in their own order', () => {
    expect(listed.get('tse:1102')).toEqual({
      pe: 10.99,
      pb: 0.75,
      dividendYield: expect.closeTo(0.0598, 9),
      date: day,
      close: 36.8,
      quarter: '2025-Q3',
    })
    // 上櫃 leaves the price out.
    expect(otc.get('otc:1240')).toEqual({
      pe: 11.87,
      pb: 1.82,
      dividendYield: expect.closeTo(0.057, 9),
      date: day,
      close: null,
      quarter: '2025-Q3',
    })
  })
  it('has no P/E of a company at a loss, but the rest', () => {
    expect(listed.get('tse:1101')).toMatchObject({ pe: null, pb: 0.8 })
    expect(otc.get('otc:1569')).toMatchObject({ pe: null, pb: 2.7, dividendYield: 0 })
  })
  it('tells a day without any from a table that changed', () => {
    const closed = twseValuationDaySchema.parse(twseClosed)
    expect(normalizeTwseValuationDay(closed, '2025-12-27')).toBeNull()
    expect(
      normalizeTpexValuationDay(tpexValuationDaySchema.parse(tpexClosed), '2025-12-27'),
    ).toBeNull()
    expect(() =>
      normalizeTwseValuationDay(twseValuationDaySchema.parse(twseDay), '2025-12-30'),
    ).toThrow(SourceError)
    const renamed = { ...twseDay, fields: twseDay.fields.with(5, 'PE') }
    expect(() => normalizeTwseValuationDay(twseValuationDaySchema.parse(renamed), day)).toThrow(
      'has no 本益比',
    )
  })
})

// Recorded 2026-12-29.
describe('shares issued on a day (partial)', () => {
  const day = '2026-12-28'
  const where = { source: 'test', list: 'test' }

  it('reads both exchanges’ tables, common stocks alone', () => {
    const listed = normalizeShares('tse', sharesSchema.parse(twseShares), day, where)!
    expect(listed.get('tse:2330')).toEqual({ shares: 25_932_364_970, close: null })
    expect([...listed.keys()].every((id) => /^tse:[1-9]\d{3}$/.test(id))).toBe(true)
    const otc = normalizeShares('otc', sharesSchema.parse(tpexShares), '2026-12-21', where)!
    expect(otc.get('otc:5309')).toEqual({ shares: 232688926, close: 47.65 })
    expect([...otc.keys()].every((id) => /^otc:[1-9]\d{3}$/.test(id))).toBe(true)
  })
  it('does not take another day, or a table without them, for an answer', () => {
    const of = sharesSchema.parse(twseShares)
    expect(() => normalizeShares('tse', of, '2026-12-25', where)).toThrow(SourceError)
    const renamed = { ...of, fields: of.fields!.map((name) => name.replace('發行', '')) }
    expect(() => normalizeShares('tse', renamed, day, where)).toThrow('發行股數')
  })
})
