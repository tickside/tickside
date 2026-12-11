import { describe, expect, it } from 'vitest'

import type { DividendPayout, PeRiver, QuarterlyResult } from '@tickside/core/domain/fundamentals'

import {
  barGeometry,
  epsChange,
  fillInProgress,
  fillLabel,
  fillPercent,
  belowReference,
  foldCalendar,
  formatDollarSum,
  formatDollars,
  formatGrowth,
  growthTrend,
  moneyUnit,
  nextRevenue,
  payoutLabel,
  quarterBefore,
  quarterRows,
  riverGeometry,
  riverLabels,
  yearToDate,
} from './fundamentals-format'

const q = (
  quarter: string,
  eps: number | null,
  epsQoq = null as number | null,
  epsYoy = null as number | null,
): QuarterlyResult => ({
  quarter,
  eps,
  revenue: null,
  revenueQoq: null,
  revenueYoy: null,
  epsQoq,
  epsYoy,
})

describe('formatGrowth', () => {
  it('keeps one decimal below 100 % and whole percents from there, signed with U+2212', () => {
    expect(formatGrowth(0.5971)).toBe('+59.7%')
    expect(formatGrowth(-0.0057)).toBe('−0.6%')
    expect(formatGrowth(31.85)).toBe('+3185%')
    expect(formatGrowth(-1)).toBe('−100%')
    // Decided on the rounded value: 99.96 % reads as a whole +100%.
    expect(formatGrowth(0.9996)).toBe('+100%')
    expect(formatGrowth(0.9994)).toBe('+99.9%')
  })

  it('drops the sign of a figure that rounds to zero, and shows a dash without one', () => {
    expect(formatGrowth(-0.0004)).toBe('0.0%')
    expect(formatGrowth(null)).toBe('—')
    expect(formatGrowth(Number.POSITIVE_INFINITY)).toBe('—')
  })
})

describe('growthTrend', () => {
  it('follows the sign formatGrowth shows, so a figure written 0.0% has no colour', () => {
    expect(growthTrend(0.5971)).toBe('up')
    expect(growthTrend(-0.0057)).toBe('down')
    expect(growthTrend(31.85)).toBe('up')
    // −0.04 % is written 0.0% without a sign; a green 0.0% would contradict the text.
    expect(growthTrend(-0.0004)).toBeNull()
    expect(growthTrend(0.0004)).toBeNull()
    expect(growthTrend(0.0005)).toBe('up') // written +0.1%
    expect(growthTrend(0)).toBeNull()
    expect(growthTrend(null)).toBeNull()
    expect(growthTrend(Number.NaN)).toBeNull()
  })
})

describe('moneyUnit', () => {
  it('uses 億元 once any amount in the column reaches 10 億', () => {
    const { unit, format } = moneyUnit([586_890_319_000, 4_764_123_000])
    expect(unit).toBe('億元')
    expect(format(586_890_319_000)).toBe('5,868.9')
    expect(format(1_900_000)).toBe('0.0')
  })

  it('uses whole 萬元 for a small company, so it does not read 0.0 億', () => {
    const { unit, format } = moneyUnit([1_900_000, 6_304_000, null])
    expect(unit).toBe('萬元')
    expect(format(1_900_000)).toBe('190')
    expect(format(null)).toBe('—')
  })
})

describe('formatDollars', () => {
  it('keeps announced amounts to four decimals, at least two, and signs losses', () => {
    // Review 2026-12-10, Yahoo data: two decimals turned 00940's 0.045 into 0.04.
    expect(formatDollars(0.045)).toBe('0.045')
    expect(formatDollars(0.3048)).toBe('0.3048')
    expect(formatDollars(9.9651)).toBe('9.9651')
    expect(formatDollars(7)).toBe('7.00')
    expect(formatDollars(-0.67)).toBe('−0.67')
    expect(formatDollars(1.5, true)).toBe('+1.50')
  })
})

describe('formatDollarSum', () => {
  it("rounds away Yahoo's float noise in yearly sums, keeping three-decimal ETF sums", () => {
    // 2330's yearly sums as Yahoo gives them (dev browser, 2026-12-10).
    expect(formatDollarSum(24.0001)).toBe('24.00')
    expect(formatDollarSum(17.9997)).toBe('18.00')
    expect(formatDollarSum(11.2496)).toBe('11.25')
    expect(formatDollarSum(0.145)).toBe('0.145')
    expect(formatDollarSum(null)).toBe('—')
  })
})

describe('quarters', () => {
  it('steps back across years', () => {
    expect(quarterBefore('2026-Q1')).toBe('2025-Q4')
    expect(quarterBefore('2026-Q3', 4)).toBe('2025-Q3')
    expect(quarterBefore('2026-Q2', 6)).toBe('2024-Q4')
  })

  it('says what happened across a loss instead of a percentage, with its colour', () => {
    expect(epsChange(2.13, 4.27, -0.5012)).toEqual({ text: '−50.1%', trend: 'down' })
    expect(epsChange(4.27, 2.4, 0.7792)).toEqual({ text: '+77.9%', trend: 'up' })
    expect(epsChange(1.2, -0.3, 5)).toEqual({ text: '轉盈', trend: 'up' })
    expect(epsChange(-0.4, 0.9, -1.44)).toEqual({ text: '轉虧', trend: 'down' })
    // Yahoo reports +31.63% for a loss that narrowed; that reads like growth, so no red either.
    expect(epsChange(-0.67, -0.98, 0.3163)).toEqual({ text: '續虧', trend: null })
    expect(epsChange(null, 1, 0.1)).toEqual({ text: '—', trend: null })
  })

  it('trusts Yahoo’s ratio only for a profit when the earlier quarter is not loaded', () => {
    expect(epsChange(3.13, undefined, -0.6038)).toEqual({ text: '−60.4%', trend: 'down' })
    expect(epsChange(-0.5, undefined, 0.2)).toEqual({ text: '—', trend: null })
    // Past +100 % the earlier quarter may have been a loss (2409: 0.21 after −0.12 is +275%).
    expect(epsChange(0.21, undefined, 2.75)).toEqual({ text: '—', trend: null })
  })

  it('does not call a quarter at exactly zero a loss', () => {
    expect(epsChange(0, 0.5, -1)).toEqual({ text: '−100%', trend: 'down' })
    expect(epsChange(0, -0.3, 1)).toEqual({ text: '—', trend: null })
    expect(epsChange(0.4, 0, null)).toEqual({ text: '—', trend: null })
  })

  it('colours a change computed without Yahoo’s ratio by its own sign', () => {
    expect(epsChange(1, 2, null)).toEqual({ text: '−50.0%', trend: 'down' })
  })

  it('sums the trailing four quarters only when all four are there', () => {
    const rows = quarterRows([
      q('2026-Q3', 29.43),
      q('2026-Q2', 27.25),
      q('2026-Q1', 22.08),
      q('2025-Q4', 19.5),
      q('2025-Q3', 17.44),
    ])
    expect(rows.map((r) => r.trailing)).toEqual([98.26, 86.27, null, null, null])
    // A gap in the middle (a quarter Yahoo skipped) breaks the sum rather than summing three.
    expect(
      quarterRows([q('2026-Q3', 1), q('2026-Q2', 1), q('2025-Q4', 1), q('2025-Q3', 1)])[0]!
        .trailing,
    ).toBeNull()
  })

  it('writes a financial company’s swings in whole percents (2881, recorded 2026-12-10)', () => {
    const rows = quarterRows([
      q('2026-Q3', 2.13, -0.5012, -0.2447),
      q('2026-Q2', 4.27, 0.7792, 7.7143),
      q('2026-Q1', 2.4),
      q('2025-Q4', 1.1),
      q('2025-Q3', 2.82),
      q('2025-Q2', 0.49),
    ])
    expect(rows[1]!.yoy).toEqual({ text: '+771%', trend: 'up' })
    expect(rows[0]!.qoq).toEqual({ text: '−50.1%', trend: 'down' })
    // The year-over-year trend each bar takes: Q3 against 2.82 fell, Q2 against 0.49 rose.
    expect(rows.map((r) => r.yoy.trend)).toEqual(['down', 'up', null, null, null, null])
  })
})

describe('yearToDate', () => {
  it('sums the latest year’s quarters under the name people use', () => {
    expect(
      yearToDate([
        q('2026-Q3', 29.43),
        q('2026-Q2', 27.25),
        q('2026-Q1', 22.08),
        q('2025-Q4', 19.5),
      ]),
    ).toEqual({ label: '2026 前三季', eps: 78.76 })
    expect(yearToDate([q('2026-Q2', 1), q('2026-Q1', -0.5)])).toEqual({
      label: '2026 上半年',
      eps: 0.5,
    })
    expect(yearToDate([q('2027-Q1', 3), q('2026-Q4', 9)])).toEqual({ label: '2027 Q1', eps: 3 })
  })

  it('gives nothing rather than a sum of fewer quarters than the label says', () => {
    expect(yearToDate([q('2026-Q3', 1), q('2026-Q1', 1)])).toBeNull()
    expect(yearToDate([q('2026-Q2', null), q('2026-Q1', 1)])).toBeNull()
    expect(yearToDate([])).toBeNull()
  })
})

describe('nextRevenue', () => {
  it('gives November until 12/10 to a company that has October', () => {
    expect(nextRevenue('2026-10', '2026-12-10')).toEqual({ month: 11, due: '12/10', late: false })
    expect(nextRevenue('2026-10', '2026-12-11').late).toBe(true)
  })

  it('crosses the year', () => {
    // 2027-01-10 is a Sunday.
    expect(nextRevenue('2026-11', '2026-12-20')).toEqual({ month: 12, due: '1/11', late: false })
    expect(nextRevenue('2026-12', '2027-02-11')).toEqual({ month: 1, due: '2/10', late: true })
  })

  it('moves a 10th that is not a business day to the next one', () => {
    // 2027-01-10 is a Sunday: December's revenue is due Monday 1/11, so 1/11 is not late yet.
    expect(nextRevenue('2026-11', '2027-01-11')).toEqual({ month: 12, due: '1/11', late: false })
    expect(nextRevenue('2026-11', '2027-01-12').late).toBe(true)
    // A holiday on Monday the 11th as well pushes it to the 12th.
    expect(nextRevenue('2026-11', '2027-01-12', new Set(['2027-01-11'])).due).toBe('1/12')
  })
})

const payout = (over: Partial<DividendPayout> & { exDate?: string; recovery?: number }) => {
  const { exDate = '2026-09-16', recovery, ...rest } = over
  return {
    fiscalYear: '2026',
    period: 'Q1',
    upcoming: false,
    cash: {
      amount: 7,
      exDate,
      payDate: null,
      recoveryDays: recovery ?? null,
      recoveryExpired: false,
    },
    stock: null,
    previousClose: 2120,
    cashYield: 0.0033,
    ...rest,
  } satisfies DividendPayout
}

describe('dividends', () => {
  it('labels fiscal periods the way they are announced', () => {
    expect(payoutLabel(payout({ period: 'Q2' }))).toBe('2026 Q2')
    expect(payoutLabel(payout({ fiscalYear: '2025', period: 'FY' }))).toBe('2025 全年')
    expect(payoutLabel(payout({ period: 'H1' }))).toBe('2026 H1')
  })

  it('finds the fill in progress on the newest ex-dividend payout, skipping an announced one', () => {
    const announced = payout({ upcoming: true, previousClose: null, exDate: '2027-03-11' })
    const today = payout({ exDate: '2026-12-10' })
    const older = payout({ exDate: '2026-09-16', recovery: 2 })
    const found = fillInProgress([announced, today, older], { price: 2116, date: '2026-12-10' })
    expect(found?.payout).toBe(today)
    // Reference 2120 − 7 = 2113; 3 of the 7 back.
    expect(found?.progress).toBeCloseTo(3 / 7)
    expect(fillLabel(today, found)).toBe('42%')
    expect(fillLabel(announced, found)).toBe('已公告')
    expect(fillLabel(older, found)).toBe('2 天')
  })

  it('waits for a trade on or after the ex date: before it, the last trade is the close before', () => {
    // Review 2026-12-10: on 2330's ex date before the first trade the quote still held 2,120,
    // the close before, which read as 填息 100%.
    const today = payout({ exDate: '2026-12-10' })
    expect(fillInProgress([today], { price: 2120, date: '2026-12-09' })).toBeNull()
    expect(fillLabel(today, null)).toBe('未填息')
    expect(fillInProgress([today], { price: 2116, date: '2026-12-10' })?.progress).toBeCloseTo(
      3 / 7,
    )
  })

  it('has no fill in progress once the newest has recovered, or without a price', () => {
    expect(
      fillInProgress([payout({ recovery: 1 }), payout({})], { price: 2200, date: '2026-12-10' }),
    ).toBeNull()
    expect(fillInProgress([payout({})], null)).toBeNull()
  })

  it('calls an older unrecovered payout 未填息, and caps a fill Yahoo has not counted at 100%', () => {
    const newest = payout({ exDate: '2026-12-10' })
    const stale = payout({ exDate: '2026-07-16', previousClose: 1480 })
    const found = fillInProgress([newest, stale], { price: 2140, date: '2026-12-10' })
    expect(fillLabel(stale, found)).toBe('未填息')
    expect(fillLabel(newest, found)).toBe('100%')
  })

  it('colours the fill by its whole percent: up once above 0 %, neutral at 0 %, capped at 100', () => {
    expect(fillPercent(3 / 7)).toEqual({ percent: 42, trend: 'up' })
    expect(fillPercent(0.004)).toEqual({ percent: 0, trend: null })
    // 貼息 is not a fill percent: the bar stays at zero.
    expect(fillPercent(-14.71)).toEqual({ percent: 0, trend: null })
  })

  it('states 貼息 as the gap under the reference, not a multiple of the dividend', () => {
    // 2330 on 12/11: closed 2,120 before a 7-dollar dividend, reference 2,113, now 2,010.
    const paid = payout({ exDate: '2026-12-10' })
    const gap = belowReference(paid, 2010)!
    expect(gap.reference).toBe(2113)
    expect(gap.gap).toBe(-103)
    expect(gap.ratio).toBeCloseTo(-0.04875, 5)
    expect(belowReference(paid, 2113)).toBeNull()
    expect(belowReference(paid, 2115)).toBeNull()
    expect(fillLabel(paid, { payout: paid, progress: -14.71 })).toBe('貼息')
    expect(fillPercent(0)).toEqual({ percent: 0, trend: null })
    expect(fillPercent(1.6)).toEqual({ percent: 100, trend: 'up' })
  })

  it('gives no progress to a payout with a stock dividend (its reference divides by new shares)', () => {
    const both = payout({ stock: { amount: 0.25, exDate: '2026-09-25', payDate: null } })
    expect(fillInProgress([both], { price: 90, date: '2026-12-10' })).toBeNull()
    expect(fillLabel(both, null)).toBe('未填息')
  })
})

describe('foldCalendar', () => {
  it('folds a run of 停券 or 暫停交易 days, keeping meetings and payouts', () => {
    const rows = foldCalendar([
      {
        kind: 'dividend',
        date: '2026-12-29',
        exDate: '2026-12-29',
        payDate: null,
        cash: 6,
        stock: null,
      },
      { kind: 'stop-lending', date: '2026-12-28' },
      { kind: 'stop-lending', date: '2026-12-24' },
      { kind: 'stop-lending', date: '2026-12-23' },
      { kind: 'shareholders-meeting', date: '2026-12-21', at: null, place: null, noTransfer: null },
      { kind: 'stop-lending', date: '2026-12-18' },
      { kind: 'other', date: '2026-09-29', label: '恢復交易' },
      { kind: 'other', date: '2026-09-24', label: '暫停交易' },
      { kind: 'other', date: '2026-09-23', label: '暫停交易' },
    ])
    expect(rows.map((r) => [r.kind, r.from ?? null, r.date, r.days ?? 1])).toEqual([
      ['dividend', null, '2026-12-29', 1],
      ['stop-lending', '2026-12-23', '2026-12-28', 3],
      ['shareholders-meeting', null, '2026-12-21', 1],
      ['stop-lending', null, '2026-12-18', 1],
      ['other', null, '2026-09-29', 1],
      ['other', '2026-09-23', '2026-09-24', 2],
    ])
  })

  it('does not let an event on a 停券 day cut the run', () => {
    // 2330: 停券 9/10, 9/11, 9/14, 9/15 with a 法說會 on 9/14.
    const rows = foldCalendar([
      { kind: 'stop-lending', date: '2026-09-15' },
      {
        kind: 'earnings-call',
        date: '2026-09-14',
        at: null,
        scope: null,
        place: null,
        information: null,
      },
      { kind: 'stop-lending', date: '2026-09-14' },
      { kind: 'stop-lending', date: '2026-09-11' },
      { kind: 'stop-lending', date: '2026-09-10' },
    ])
    // Ordered by first day, the label it shows: the 法說會 on 9/14 before 停券 from 9/10.
    expect(rows.map((r) => [r.kind, r.from ?? null, r.date, r.days ?? 1])).toEqual([
      ['earnings-call', null, '2026-09-14', 1],
      ['stop-lending', '2026-09-10', '2026-09-15', 4],
    ])
  })

  it('keeps other events of one name apart, even on adjacent rows or the same day', () => {
    // Review 2026-12-10, 3529: two 董監質押 on 7/29 and 7/14 are two facts, not a run.
    const rows = foldCalendar([
      { kind: 'other', date: '2026-07-29', label: '董監質押' },
      { kind: 'other', date: '2026-07-14', label: '董監質押' },
      { kind: 'other', date: '2026-05-13', label: '董監質押' },
      { kind: 'other', date: '2026-05-13', label: '董監質押' },
    ])
    expect(rows).toHaveLength(4)
    expect(rows.every((r) => r.days === undefined)).toBe(true)
  })

  it('starts a new run after a gap of more than four days', () => {
    const rows = foldCalendar([
      { kind: 'stop-lending', date: '2026-12-28' },
      { kind: 'stop-lending', date: '2026-12-18' },
    ])
    expect(rows).toHaveLength(2)
  })

  it('does not mutate the source', () => {
    const source = [
      { kind: 'stop-lending' as const, date: '2026-12-09' },
      { kind: 'stop-lending' as const, date: '2026-12-08' },
    ]
    foldCalendar(source)
    expect(source[0]).toEqual({ kind: 'stop-lending', date: '2026-12-09' })
  })
})

/** Six months against three multiples of a trailing EPS that rises once (bands are multiple × EPS). */
const EPS = [10, 10, 10, 12, 12, 12]
const MULTIPLES = [10, 15, 20]
const river: PeRiver = {
  months: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
  avgPrice: [120, 130, 150, 170, 200, 210],
  eps4q: EPS,
  multiples: MULTIPLES,
  bands: MULTIPLES.map((m) => EPS.map((eps) => m * eps)),
}

describe('riverGeometry', () => {
  it('spans every band and the price, so a price above the dearest band is not clipped', () => {
    const geometry = riverGeometry(river, 100, 60)!
    expect(geometry.bands).toHaveLength(2)
    expect(geometry.lines).toHaveLength(3)
    // From the cheapest band (10 × 10) to the dearest (20 × 12); the price sits inside.
    expect([geometry.min, geometry.max]).toEqual([100, 240])
    expect(geometry.y(geometry.max)).toBe(0)
    expect(geometry.y(geometry.min)).toBe(60)

    const high = {
      ...river,
      avgPrice: river.avgPrice.map((v, i) => (i === river.months.length - 1 ? 1e6 : v)),
    }
    expect(riverGeometry(high, 100, 60)!.max).toBe(1e6)
  })

  it('has no river without bands (a loss-making 6550, an ETF)', () => {
    const loss = {
      ...river,
      eps4q: [-4.47, -4.47, -4.47, -4.47, -4.47, -4.47],
      multiples: [],
      bands: [],
    }
    expect(riverGeometry(loss, 100, 60)).toBeNull()
  })

  it('fills a band only over the months where both of its edges exist', () => {
    const late = {
      ...river,
      bands: river.bands.map((band) => band.map((v, i) => (i < 3 ? null : v))),
    }
    const polygon = riverGeometry(late, 100, 60)!.bands[0]!
    // Three months on top, three on the bottom, starting at month 3 (x = 60).
    expect(polygon.split(' ')).toHaveLength(6)
    expect(polygon.startsWith('60.00,')).toBe(true)
  })

  it('breaks the price line where a month has no price', () => {
    const gappy = { ...river, avgPrice: river.avgPrice.map((v, i) => (i === 2 ? null : v)) }
    expect(riverGeometry(gappy, 100, 60)!.price).toHaveLength(2)
  })

  it('labels the cheapest and dearest multiples and drops ones that would overlap', () => {
    const geometry = riverGeometry(river, 100, 60)!
    const roomy = riverLabels(geometry, river, 1)
    expect(roomy.map((l) => l.multiple)).toEqual(river.multiples)
    const tight = riverLabels(geometry, river, 1000)
    expect(tight.map((l) => l.multiple)).toEqual([river.multiples[0], river.multiples.at(-1)])
  })
})

describe('barGeometry', () => {
  it('hangs a loss below the zero line and scales profits from zero', () => {
    const { bars, zeroY } = barGeometry([2, -1, null, 4], 40, 50)
    // Range −1…4 over 50 units: zero at 40.
    expect(zeroY).toBe(40)
    expect(bars.map((b) => b.index)).toEqual([0, 1, 3])
    expect(bars[0]).toMatchObject({ y: 20, height: 20 })
    expect(bars[1]).toMatchObject({ y: 40, height: 10 })
    expect(bars[2]).toMatchObject({ y: 0, height: 40 })
    expect(bars[2]!.x).toBeCloseTo(31.25)
  })

  it('puts the zero line at the bottom when every value is positive', () => {
    const { bars, zeroY } = barGeometry([5, 10], 20, 30)
    expect(zeroY).toBe(30)
    expect(bars[0]).toMatchObject({ y: 15, height: 15 })
  })
})
