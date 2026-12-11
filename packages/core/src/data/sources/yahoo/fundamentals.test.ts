import { describe, expect, it } from 'vitest'

import calendar2330 from '../../../../tests/fixtures/yahoo/calendar-2330.json'
import dividends2330 from '../../../../tests/fixtures/yahoo/dividends-2330.json'
import company0050 from '../../../../tests/fixtures/yahoo/fundamental-0050.json'
import company2330 from '../../../../tests/fixtures/yahoo/fundamental-2330.json'
import dividends2881 from '../../../../tests/fixtures/yahoo/dividends-2881.json'
import river2330 from '../../../../tests/fixtures/yahoo/per-river-2330.json'
import river6550 from '../../../../tests/fixtures/yahoo/per-river-6550.json'
import month0050 from '../../../../tests/fixtures/yahoo/revenues-month-0050.json'
import month2330 from '../../../../tests/fixtures/yahoo/revenues-month-2330.json'
import quarter2330 from '../../../../tests/fixtures/yahoo/revenues-quarter-2330.json'
import {
  calendarSchema,
  companySchema,
  dividendsSchema,
  normalizeCalendar,
  normalizeCompany,
  normalizeDividends,
  normalizeMonthlyRevenue,
  normalizePeRiver,
  normalizeQuarterlyResults,
  peRiverSchema,
  revenuesSchema,
} from './fundamentals'

// All recorded 2026-12-10 ~11:40 Taipei.
const TODAY = '2026-12-10'
const rows = (body: unknown) => revenuesSchema.parse(body).data.result.revenues

describe('normalizeMonthlyRevenue', () => {
  const months = normalizeMonthlyRevenue(rows(month2330))

  it('reads 60 months newest first, matching TWSE t187ap05_L for October', () => {
    expect(months).toHaveLength(60)
    expect(months[0]).toEqual({
      month: '2026-10',
      revenue: 586_890_319_000,
      ytd: 4_485_617_293_000,
      mom: 0.1466,
      yoy: 0.5971,
      ytdYoy: 0.4329,
    })
    expect(months.at(-1)!.month).toBe('2021-11')
  })

  it('is empty for an ETF', () => {
    expect(normalizeMonthlyRevenue(rows(month0050))).toEqual([])
  })
})

describe('normalizeQuarterlyResults', () => {
  it("reads each quarter's own EPS, matching TWSE's 78.75 cumulative for 2026 Q1–Q3", () => {
    const quarters = normalizeQuarterlyResults(rows(quarter2330))
    expect(quarters).toHaveLength(20)
    expect(quarters.slice(0, 3).map((q) => [q.quarter, q.eps])).toEqual([
      ['2026-Q3', 29.43],
      ['2026-Q2', 27.25],
      ['2026-Q1', 22.08],
    ])
    expect(quarters[0]).toMatchObject({ revenue: 1_494_243_284_000, epsYoy: 0.6875 })
  })
})

describe('normalizeDividends', () => {
  it('splits payouts from yearly totals, grouped by the year the cash is paid', () => {
    const { payouts, years } = normalizeDividends(dividendsSchema.parse(dividends2330), TODAY)
    // 2026 Q2 goes ex on 2026-12-10 but pays in January, so it counts toward 2027.
    expect(years[0]).toEqual({ year: '2027', cash: 16, stock: null, cashYield: 0.0075 })
    // 2026 Q3 goes ex on 2027-03-11: no close before it yet (Yahoo gives today's instead).
    expect(payouts[0]).toMatchObject({ period: 'Q3', upcoming: true, previousClose: null })
    expect(payouts[1]).toEqual({
      fiscalYear: '2026',
      period: 'Q2',
      upcoming: false,
      cash: {
        amount: 7,
        exDate: '2026-12-10',
        payDate: '2027-01-07',
        recoveryDays: null,
        recoveryExpired: false,
      },
      stock: null,
      previousClose: 2120,
      cashYield: 0.0033,
    })
    // Back to the first payout, with no close on record before it.
    expect(payouts.at(-1)).toMatchObject({ fiscalYear: '1991', previousClose: null })
  })

  it('keeps a stock dividend with its own ex date beside the cash one', () => {
    const { payouts } = normalizeDividends(dividendsSchema.parse(dividends2881), TODAY)
    const fy2024 = payouts.find((p) => p.fiscalYear === '2024')!
    expect(fy2024.cash).toMatchObject({ amount: 4.25, exDate: '2025-07-01', recoveryDays: 32 })
    expect(fy2024.stock).toEqual({ amount: 0.25, exDate: '2025-09-25', payDate: '2025-11-14' })
    // Review 2026-12-10, TWSE STOCK_DAY: Yahoo's close (89) is before the later stock ex date;
    // the close before the cash ex date was 87.30, which its yield uses (4.25 / 87.3 = 4.87 %).
    expect(fy2024.previousClose).toBeNull()
    expect(fy2024.cashYield).toBe(0.0487)
  })

  it('is empty for a company that never paid', () => {
    expect(normalizeDividends({ dividendByYear: [] }, TODAY)).toEqual({ payouts: [], years: [] })
  })
})

describe('normalizeCalendar', () => {
  const events = normalizeCalendar(calendarSchema.parse(calendar2330))

  it('reads each kind of event with its details', () => {
    expect(events).toHaveLength(30)
    expect(events.find((e) => e.kind === 'dividend')).toEqual({
      kind: 'dividend',
      date: '2027-03-11',
      exDate: '2027-03-11',
      payDate: '2027-04-08',
      cash: 9,
      stock: null,
    })
    expect(events.find((e) => e.kind === 'shareholders-meeting')).toMatchObject({
      date: '2026-06-04',
      noTransfer: { from: '2026-04-06', to: '2026-06-04' },
    })
    expect(events.find((e) => e.kind === 'earnings-call')).toMatchObject({ scope: '國外' })
    expect(events.filter((e) => e.kind === 'stop-lending')).toHaveLength(13)
  })

  it('keeps an unknown event type under its own label', () => {
    const [event] = normalizeCalendar({
      calendars: [
        { date: '2026-12-01T00:00:00+08:00', eventType: 'newThing', eventTypeName: '新事件' },
      ],
    })
    expect(event).toEqual({ kind: 'other', date: '2026-12-01', label: '新事件' })
  })
})

describe('normalizePeRiver', () => {
  it('reads six multiples with a band each, oldest month first', () => {
    const river = normalizePeRiver(peRiverSchema.parse(river2330))
    expect(river.multiples).toEqual([12.5, 17, 21.5, 25.9, 30.4, 34.9])
    expect(river.months[0]).toBe('2022-01')
    expect(river.months).toHaveLength(60)
    expect(river.bands).toHaveLength(6)
    expect(river.bands[0]![0]).toBe(287.63)
    // The band is the multiple times the trailing EPS: 12.5 × 23.01.
    expect(river.eps4q[0]! * 12.5).toBeCloseTo(river.bands[0]![0]!, 1)
  })

  it('has no bands for a loss-making company, only prices and EPS', () => {
    const river = normalizePeRiver(peRiverSchema.parse(river6550))
    expect(river.multiples).toEqual([])
    expect(river.bands).toEqual([])
    expect(river.eps4q[0]).toBe(-0.81)
    expect(river.avgPrice[0]).toBeNull()
  })
})

// Recorded 2026-12-11 ~12:50 Taipei.
describe('normalizeCompany', () => {
  it("reads a company's people, business and share count", () => {
    const company = normalizeCompany(companySchema.parse(company2330))
    expect(company).toMatchObject({
      nameEn: 'TSMC',
      sector: '半導體',
      founded: '1987-02-21',
      listed: '1994-09-05',
      chairman: '魏哲家',
      president: '魏哲家',
      website: 'https://www.tsmc.com',
      auditor: '勤業眾信聯合會計師事務所',
      capital: 259_323_649_700,
      shares: 25_932_364_970,
      directorsHolding: 0.065,
      updated: Date.parse('2026-12-11T00:02:38Z'),
    })
    // Yahoo's line breaks are CRLF inside the text: kept as plain newlines.
    expect(company.business).toContain('積體電路\n以及')
    expect(company.business).not.toContain('\r')
  })

  it('reads an ETF with its issuer and no shares or business', () => {
    const etf = normalizeCompany(companySchema.parse(company0050))
    expect(etf).toMatchObject({ sector: 'ETF', listed: '2003-06-30', shares: null, business: null })
  })
})
