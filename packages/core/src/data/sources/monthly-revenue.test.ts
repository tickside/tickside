import { describe, expect, it } from 'vitest'

import tpex from '../../../tests/fixtures/tpex/monthly-revenue-partial.json'
import twse from '../../../tests/fixtures/twse/monthly-revenue-partial.json'
import { monthlyRevenueSchema, normalizeMonthlyRevenue } from './monthly-revenue'

const at = { source: 'test', list: 'test' }
const read = (venue: 'tse' | 'otc', rows: unknown) =>
  normalizeMonthlyRevenue(venue, monthlyRevenueSchema(at).parse(rows))

describe('normalizeMonthlyRevenue (partial, recorded 2026-12-28, month 2026-11)', () => {
  const listed = read('tse', twse)

  it('reads a company with its industry, in NT$ and ratios', () => {
    expect(listed.find(({ id }) => id === 'tse:2330')).toEqual({
      id: 'tse:2330',
      name: '台積電',
      industry: '半導體業',
      month: '2026-11',
      revenue: 561_906_541_000,
      mom: expect.any(Number),
      yoy: expect.closeTo(0.6353, 4),
      ytd: 5_047_523_834_000,
      ytdYoy: expect.closeTo(0.4529, 4),
    })
  })

  it('has no growth where there was nothing a year before', () => {
    expect(listed.find(({ id }) => id === 'tse:6838')?.yoy).toBeNull()
  })

  it('has the industries even without the sums of the year', () => {
    const without = twse.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([name]) => !name.startsWith('累計'))),
    )
    const empty = twse.map((row) => ({ ...row, '累計營業收入-當月累計營收': null }))
    for (const rows of [without, empty]) {
      expect(read('tse', rows).find(({ id }) => id === 'tse:2330')).toMatchObject({
        industry: '半導體業',
        ytd: null,
      })
    }
  })

  it('leaves out what is not a common stock', () => {
    expect(twse.some(({ 公司代號: code }) => code === '9105')).toBe(true)
    expect(listed.some(({ id }) => id === 'tse:9105')).toBe(false)
  })

  it('names the financial industry alike on both exchanges', () => {
    const industryOf = (rows: typeof listed, id: string) =>
      rows.find((row) => row.id === id)?.industry
    expect(industryOf(listed, 'tse:2881')).toBe('金融保險業')
    expect(industryOf(read('otc', tpex), 'otc:5864')).toBe('金融保險業')
  })

  it('keeps a month of negative revenue', () => {
    expect(read('otc', tpex).find(({ id }) => id === 'otc:5864')?.revenue).toBe(-1_999_731_000)
  })
})
