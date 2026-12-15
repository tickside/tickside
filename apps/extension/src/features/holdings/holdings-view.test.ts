import { describe, expect, it } from 'vitest'

import { valuePosition, yearTotals } from '@tickside/core/compute/positions'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionAdjustment, PositionTrade } from '@tickside/core/domain/position'
import type { Quote } from '@tickside/core/domain/quote'

import { DEFAULT_HOLDINGS_SETTINGS, type Holding } from '@/domain/holdings'

import {
  dayLabel,
  daysBetween,
  dividendSums,
  formatSignedMoney,
  openRows,
  payoutsNeeded,
  portfolioTotals,
  positionRow,
  priceForReturn,
  readableMessage,
  realizedEvents,
  realizedSummary,
  realizedYears,
  sharesText,
  shortDate,
  suggestsMissingSplit,
  unpaidDividends,
  type RowInput,
} from './holdings-view'
import { periodRange, upcomingRange } from './realized-period'

const TSMC = 'tse:2330' as InstrumentId
const ETF = 'tse:0050' as InstrumentId
const settings = DEFAULT_HOLDINGS_SETTINGS

const buy = (date: string, shares: number, price: number, fee = 0): PositionTrade => ({
  date,
  side: 'buy',
  shares,
  price,
  fee,
  tax: 0,
})
const sell = (date: string, shares: number, price: number, fee = 0, tax = 0): PositionTrade => ({
  date,
  side: 'sell',
  shares,
  price,
  fee,
  tax,
})

/** A quote at `price` against `prevClose`, traded at noon Taipei on `date`. */
function quote(id: InstrumentId, price: number | null, prevClose: number, date: string): Quote {
  return {
    id,
    name: id,
    price,
    prevClose,
    open: null,
    high: null,
    low: null,
    volume: null,
    limitUp: null,
    limitDown: null,
    bids: [],
    asks: [],
    time: Date.parse(`${date}T12:00:00+08:00`),
  }
}

function stockDividend(exDate: string, perShare: number): DividendPayout {
  return {
    fiscalYear: '2025',
    period: 'FY',
    upcoming: false,
    cash: null,
    stock: { amount: perShare, exDate, payDate: null },
    previousClose: null,
    cashYield: null,
  }
}

const input = (overrides: Partial<RowInput>): RowInput => ({
  quote: undefined,
  payouts: [],
  settings,
  today: '2026-12-15',
  ...overrides,
})

describe('positionRow: payouts decide whether there are figures (ADR 0020, as the background)', () => {
  const holding: Holding = { id: TSMC, trades: [buy('2026-03-02', 1000, 500)] }
  const live = quote(TSMC, 600, 590, '2026-12-15')

  it('has no figures while the payouts load, or when they failed', () => {
    const pending = positionRow(holding, input({ quote: live, payouts: undefined }))
    expect(pending.state).toBe('pending')
    expect(pending.value).toBeNull()
    expect(pending.realized).toBeNull()

    const failed = positionRow(holding, input({ quote: live, payouts: null }))
    expect(failed.state).toBe('unavailable')
    expect(failed.value).toBeNull()
    // Still open: the shape of the position is known without them.
    expect(failed.ledger.shares).toBe(1000)
  })

  it('counts shares from a stock dividend, so selling them adds up', () => {
    // 1000 shares, 1 NT$ stock dividend (100 new shares), then all 1100 sold.
    const trades = [buy('2026-03-02', 1000, 500), sell('2026-09-01', 1100, 550)]
    const withDividend = positionRow(
      { id: TSMC, trades },
      input({ payouts: [stockDividend('2026-08-03', 1)] }),
    )
    expect(withDividend.state).toBe('ok')
    expect(withDividend.closedOn).toBe('2026-09-01')
    expect(withDividend.realized).toBe(1100 * 550 - 500_000)

    // Without that payout the same sell is of more than was held: no figures, listed as open.
    const without = positionRow({ id: TSMC, trades }, input({ payouts: [] }))
    expect(without.state).toBe('mismatch')
    expect(without.closedOn).toBeNull()
    expect(openRows([without])).toHaveLength(1)
  })

  it('values at the previous close before the day’s first trade', () => {
    const row = positionRow(holding, input({ quote: quote(TSMC, null, 590, '2026-12-15') }))
    expect(row.price).toBe(590)
    expect(row.value?.marketValue).toBe(590_000)
    expect(row.changeRatio).toBeNull()
  })

  it('takes a quote without a time as today’s, not 1970’s', () => {
    const untimed = { ...quote(TSMC, 600, 590, '2026-12-15'), time: 0 }
    const row = positionRow(holding, input({ quote: untimed }))
    expect(row.session).toBe('2026-12-15')
    expect(row.day).toBe(10_000)
    expect(dayLabel(row.session, '2026-12-15')).toBe('今日')
  })

  it('gives the day figure of the quote’s own session when the market is shut today', () => {
    // Bought Friday at 580; on Saturday the quote is still Friday's (600 against 590).
    const trades = [buy('2026-12-11', 1000, 580, 20)]
    const friday = quote(TSMC, 600, 590, '2026-12-11')
    const row = positionRow({ id: TSMC, trades }, input({ quote: friday, today: '2026-12-12' }))
    expect(row.session).toBe('2026-12-11')
    // Friday's buy moved from its own price, net of its fee; not from the previous close.
    expect(row.day).toBe((600 - 580) * 1000 - 20)
    // What selling now costs is still priced by today's rules.
    const now = valuePosition(
      TSMC,
      row.ledger,
      trades,
      { price: 600, prevClose: 590 },
      '2026-12-12',
      settings.fees,
    )
    expect(row.value?.unrealized).toBe(now.unrealized)
  })
})

describe('openRows, portfolioTotals', () => {
  const today = '2026-12-15'
  const rows = [
    positionRow(
      { id: TSMC, trades: [buy('2026-01-05', 1000, 500)] },
      input({ quote: quote(TSMC, 600, 600, today) }),
    ),
    positionRow(
      { id: ETF, trades: [buy('2026-01-05', 2000, 150)] },
      input({ quote: quote(ETF, 200, 190, today) }),
    ),
    // Closed this year with a gain of 10,000.
    positionRow(
      { id: 'tse:2317', trades: [buy('2026-02-02', 1000, 100), sell('2026-06-01', 1000, 110)] },
      input({}),
    ),
    // Closed two years ago.
    positionRow(
      { id: 'tse:2303', trades: [buy('2024-02-02', 1000, 50), sell('2024-06-03', 1000, 40)] },
      input({}),
    ),
  ]

  it('lists open positions by market value with their weights', () => {
    const open = openRows(rows)
    expect(open.map((row) => row.id)).toEqual([TSMC, ETF])
    expect(open[0]!.weight).toBeCloseTo(600_000 / 1_000_000)
    expect(open[1]!.weight).toBeCloseTo(400_000 / 1_000_000)
  })

  it('sums the open positions only: closed ones are 已實現’s', () => {
    const totals = portfolioTotals(rows)
    expect(totals.marketValue).toBe(1_000_000)
    expect(totals.cost).toBe(800_000)
    expect(totals.unrealized).toBe(rows[0]!.value!.unrealized + rows[1]!.value!.unrealized)
    expect(totals.return).toBeCloseTo(totals.unrealized / 800_000)
    expect(totals.day).toBe(20_000)
    expect(totals.dayOther).toBe(0)
    expect([totals.priced, totals.unpriced]).toEqual([2, 0])
  })

  it('adds up the day of the latest session only, and counts the others', () => {
    // 2317 has not traded today: its quote is Friday's, its move Friday's.
    const stale = positionRow(
      { id: 'tse:2317', trades: [buy('2026-01-05', 1000, 100)] },
      input({ quote: quote('tse:2317', 105, 100, '2026-12-11') }),
    )
    expect(stale.day).toBe(5_000)
    const totals = portfolioTotals([...rows, stale])
    expect(totals.session).toBe(today)
    expect(totals.day).toBe(20_000)
    expect(totals.dayOther).toBe(1)
    // Its value still counts: only the day's move is of another day.
    expect(totals.marketValue).toBe(1_105_000)
  })

  it('takes the latest session whatever order the rows come in', () => {
    const friday = positionRow(
      { id: 'tse:2317', trades: [buy('2026-01-05', 1000, 100)] },
      input({ quote: quote('tse:2317', 105, 100, '2026-12-11') }),
    )
    const totals = portfolioTotals([friday, ...rows])
    expect(totals.session).toBe(today)
    expect(totals.day).toBe(20_000)
  })

  it('leaves out positions whose payouts are not in, and says how many', () => {
    const waiting = positionRow(
      { id: 'tse:00878', trades: [buy('2026-03-02', 1000, 20)] },
      input({ payouts: undefined, quote: undefined }),
    )
    const oldWaiting = positionRow(
      { id: 'tse:1101', trades: [buy('2023-03-02', 1000, 20), sell('2023-05-02', 1000, 25)] },
      input({ payouts: undefined }),
    )
    const totals = portfolioTotals([...rows, waiting, oldWaiting])
    // The open one waits for its payouts; the closed one is not 庫存's at all.
    expect(totals.unpriced).toBe(1)
    expect(totals.marketValue).toBe(1_000_000)
  })
})

const cash = (exDate: string, payDate: string, amount: number): DividendPayout => ({
  fiscalYear: '2025',
  period: 'FY',
  upcoming: false,
  cash: { amount, exDate, payDate, recoveryDays: null, recoveryExpired: false },
  stock: null,
  previousClose: null,
  cashYield: null,
})

describe('realizedSummary (the 已實現 page)', () => {
  const rows = [
    // Sold half in March (+10,000), half in November (−5,000); 2 NT$ paid in August on the 1,000 left.
    positionRow(
      {
        id: TSMC,
        trades: [
          buy('2026-01-05', 2000, 100),
          sell('2026-03-02', 1000, 110),
          sell('2026-11-02', 1000, 95),
        ],
      },
      input({ payouts: [cash('2026-07-01', '2026-08-01', 2)] }),
    ),
    // Still held, never sold: no realization, so not listed.
    positionRow(
      { id: ETF, trades: [buy('2026-01-05', 1000, 150)] },
      input({ quote: quote(ETF, 160, 150, '2026-12-15') }),
    ),
    // Closed in 2025 (+3,000).
    positionRow(
      { id: 'tse:2317', trades: [buy('2025-02-03', 1000, 100), sell('2025-06-02', 1000, 103)] },
      input({}),
    ),
  ]

  it('sums the period’s sales and dividends over every position, closed ones included', () => {
    const year = realizedSummary(rows, { from: '2026-01-01', to: '2026-12-31' })
    expect(year.holdings.map((holding) => holding.row.id)).toEqual([TSMC])
    expect(year.realized).toBe(5_000)
    expect(year.sales).toBe(2)
    expect(year.return).toBeCloseTo(5_000 / 200_000)
    expect(year.dividendIncome).toBe(2_000)

    const all = realizedSummary(rows, {})
    expect(all.holdings.map((holding) => holding.row.id)).toEqual([TSMC, 'tse:2317'])
    expect(all.realized).toBe(8_000)
  })

  it('cuts at the period’s bounds', () => {
    const spring = realizedSummary(rows, { from: '2026-03-02', to: '2026-08-01' })
    expect(spring.realized).toBe(10_000)
    expect(spring.dividendIncome).toBe(2_000)
    expect(spring.holdings[0]!.lastOn).toBe('2026-08-01')
    const none = realizedSummary(rows, { from: '2026-03-03', to: '2026-07-31' })
    expect(none.holdings).toEqual([])
    expect(none.return).toBeNull()
  })

  it('counts the positions it cannot figure that could have realized something', () => {
    const waiting = positionRow(
      { id: 'tse:00878', trades: [buy('2026-03-02', 1000, 20), sell('2026-05-04', 1000, 21)] },
      input({ payouts: undefined }),
    )
    const failed = positionRow(
      { id: 'tse:1101', trades: [buy('2026-03-02', 1000, 20)] },
      input({ payouts: null }),
    )
    // Closed long before: nothing it could have realized this year.
    const old = positionRow(
      { id: 'tse:2303', trades: [buy('2023-03-02', 1000, 20), sell('2023-05-02', 1000, 25)] },
      input({ payouts: null }),
    )
    // Bought after the period: nothing either.
    const later = positionRow(
      { id: 'tse:2454', trades: [buy('2026-12-01', 1000, 20)] },
      input({ payouts: undefined }),
    )
    const year = realizedSummary([...rows, waiting, failed, old, later], {
      from: '2026-01-01',
      to: '2026-11-30',
    })
    expect(year.pending).toBe(1)
    expect(year.unavailable).toEqual(['tse:1101'])
    expect(year.mismatched).toEqual([])
    expect(year.realized).toBe(5_000)
  })

  it('names the positions whose trades do not add up apart from those without payouts', () => {
    const oversold = positionRow(
      { id: 'tse:2603', trades: [buy('2026-03-02', 1000, 20), sell('2026-05-04', 2000, 21)] },
      input({}),
    )
    expect(oversold.state).toBe('mismatch')
    const year = realizedSummary([...rows, oversold], { from: '2026-01-01', to: '2026-12-31' })
    expect(year.mismatched).toEqual(['tse:2603'])
    expect(year.unavailable).toEqual([])
    expect(year.realized).toBe(5_000)
  })
})

describe('realizedEvents (a position’s lines on the 已實現 page)', () => {
  const row = positionRow(
    {
      id: TSMC,
      trades: [
        buy('2026-01-05', 3000, 100),
        sell('2026-03-02', 1000, 110),
        sell('2026-08-01', 1000, 95),
        sell('2026-11-02', 500, 120),
      ],
    },
    // Paid on the day of the second sale: on one day the sale comes first.
    input({ payouts: [cash('2026-07-01', '2026-08-01', 2)] }),
  )

  it('lists the period’s sales and dividends newest first, each sale with its trade’s price', () => {
    const [part] = realizedSummary([row], { from: '2026-03-03', to: '2026-12-31' }).holdings
    const events = realizedEvents(part!)
    expect(events.map((event) => [event.kind, event.date])).toEqual([
      ['sale', '2026-11-02'],
      ['sale', '2026-08-01'],
      ['dividend', '2026-08-01'],
    ])
    const prices = events.map((event) => (event.kind === 'sale' ? event.price : null))
    expect(prices).toEqual([120, 95, null])
    // The dividend on the 2,000 held the evening before its ex date.
    const dividend = events[2]!
    expect(dividend.kind === 'dividend' && dividend.receipt.income).toBe(4_000)
  })
})

describe('realizedYears, and a dividend paid after today', () => {
  const rows = [
    positionRow(
      { id: TSMC, trades: [buy('2024-01-05', 2000, 100), sell('2024-03-04', 1000, 110)] },
      // Paid in January 2026 for an ex date in December 2025.
      input({ payouts: [cash('2025-12-18', '2026-01-15', 2)] }),
    ),
    // Without payouts yet: its 2023 sale is not known to be anything until they come.
    positionRow(
      { id: ETF, trades: [buy('2023-01-05', 1000, 100), sell('2023-03-01', 1000, 110)] },
      input({ payouts: undefined }),
    ),
  ]

  it('offers the years with something realized, newest first, this year always', () => {
    // 2024's sale, 2026's dividend (by its pay date, not 2025's ex date).
    expect(realizedYears(rows, '2026-12-15')).toEqual(['2026', '2024'])
    expect(realizedYears(rows, '2027-01-04')).toEqual(['2027', '2026', '2024'])
    // Before its pay date's year: not a year to offer yet.
    expect(realizedYears(rows, '2025-12-20')).toEqual(['2025', '2024'])
  })

  it('leaves a dividend paid after today out of every sum, 全部 and this year alike', () => {
    // Today is the day before the pay date: nothing of it is realized yet.
    const today = '2026-01-14'
    for (const period of [{ kind: 'all' }, { kind: 'year', year: '2026' }] as const) {
      const sums = realizedSummary(rows, periodRange(period, today))
      expect(sums.dividendIncome).toBe(0)
      expect(sums.holdings.some((holding) => holding.range.dividends.length > 0)).toBe(false)
      // It is the 待發放 line's.
      const upcoming = upcomingRange(period, today)!
      expect(realizedSummary(rows, upcoming).dividendIncome).toBe(2_000)
    }
    // Paid: in the sums.
    expect(realizedSummary(rows, periodRange({ kind: 'all' }, '2026-01-15')).dividendIncome).toBe(
      2_000,
    )
  })
})

describe('payoutsNeeded', () => {
  const holdings: Holding[] = [
    { id: TSMC, trades: [buy('2020-01-02', 1000, 300)] },
    { id: ETF, trades: [buy('2025-03-03', 1000, 100), sell('2025-04-01', 1000, 110)] },
    { id: 'tse:2303', trades: [buy('2023-02-02', 1000, 50), sell('2023-06-03', 1000, 40)] },
  ]

  it('fetches open positions and those traded since last year, not older closed ones', () => {
    expect(payoutsNeeded(holdings, '2026-12-15', false)).toEqual([TSMC, ETF])
  })

  it('fetches every one while the closed list is shown', () => {
    expect(payoutsNeeded(holdings, '2026-12-15', true)).toHaveLength(3)
  })
})

const cashDividend = (exDate: string, perShare: number): DividendPayout => ({
  fiscalYear: '2025',
  period: 'FY',
  upcoming: false,
  cash: { amount: perShare, exDate, payDate: exDate, recoveryDays: null, recoveryExpired: false },
  stock: null,
  previousClose: null,
  cashYield: null,
})

describe('dividendSums', () => {
  const holding: Holding = { id: TSMC, trades: [buy('2026-01-05', 1000, 500)] }
  const payouts = [cashDividend('2026-06-11', 5), cashDividend('2026-09-10', 5)]

  it('counts what lowered the cost apart from the income, as the year rows do', () => {
    const reduce = { ...settings, cashDividends: 'reduce-cost' as const }
    const row = positionRow(holding, input({ payouts, settings: reduce }))
    const sums = dividendSums(row.ledger)
    expect(sums).toEqual({ income: 0, reducedCost: 10_000 })
    const year = yearTotals(row.trades, row.ledger).find((entry) => entry.year === '2026')!
    expect(sums.income).toBe(year.dividends)
  })

  it('is all income when dividends do not lower the cost', () => {
    const row = positionRow(holding, input({ payouts }))
    expect(dividendSums(row.ledger)).toEqual({ income: 10_000, reducedCost: 0 })
  })
})

describe('priceForReturn', () => {
  const ledger = { shares: 1000, cost: 500_713 }
  const returnAt = (price: number) =>
    valuePosition(TSMC, ledger, [], { price, prevClose: price }, '2026-12-15', settings.fees)
      .return!

  it('finds the break-even on the tick at or above it (selling costs fee and tax)', () => {
    const price = priceForReturn(TSMC, ledger, 0, settings, '2026-12-15', 'up')!
    // 500–1,000 trades in whole dollars: the first price that breaks even, not 502.6.
    expect(Number.isInteger(price)).toBe(true)
    expect(price).toBeGreaterThan(500.713)
    expect(returnAt(price)).toBeGreaterThanOrEqual(0)
    expect(returnAt(price - 1)).toBeLessThan(0)
  })

  it('rounds a break-even like 602.05 up to 603, never down to 602', () => {
    // An average of 600 breaks even a little over 602 (fee and tax on the way out).
    const at600 = { shares: 1000, cost: 600_000 }
    const value = (price: number) =>
      valuePosition(TSMC, at600, [], { price, prevClose: price }, '2026-12-15', settings.fees)
        .return!
    expect(value(602)).toBeLessThan(0)
    expect(priceForReturn(TSMC, at600, 0, settings, '2026-12-15', 'up')).toBe(603)
  })

  it('steps by 5 from 1,000 up: 1,204 becomes 1,205', () => {
    // An average of 1,199 breaks even a little over 1,204.
    const at1199 = { shares: 1000, cost: 1_199_000 }
    const value = (price: number) =>
      valuePosition(TSMC, at1199, [], { price, prevClose: price }, '2026-12-15', settings.fees)
        .return!
    expect(value(1204)).toBeLessThan(0)
    expect(value(1205)).toBeGreaterThanOrEqual(0)
    expect(priceForReturn(TSMC, at1199, 0, settings, '2026-12-15', 'up')).toBe(1205)
  })

  it('finds a stop-loss on the tick at or below it', () => {
    const price = priceForReturn(TSMC, ledger, -0.1, settings, '2026-12-15', 'down')!
    // Around 450 the tick is 0.5.
    expect(price * 2).toBe(Math.round(price * 2))
    // At that price the loss has reached 10 %; one tick up it has not.
    expect(returnAt(price)).toBeLessThanOrEqual(-0.1)
    expect(returnAt(price + 0.5)).toBeGreaterThan(-0.1)
  })

  it('is null for a flat position', () => {
    expect(priceForReturn(TSMC, { shares: 0, cost: 0 }, 0, settings, '2026-12-15', 'up')).toBeNull()
  })
})

describe('display text', () => {
  it('writes shares as 張 and 股', () => {
    expect(sharesText(2500)).toBe('2 張 500 股')
    expect(sharesText(3000)).toBe('3 張')
    expect(sharesText(80)).toBe('80 股')
    expect(sharesText(1_234_000)).toBe('1,234 張')
  })

  it('rounds money to the dollar with a real minus and no −0', () => {
    expect(formatSignedMoney(1234.5)).toBe('+1,235')
    expect(formatSignedMoney(-56.2)).toBe('−56')
    expect(formatSignedMoney(-0.3)).toBe('0')
    expect(formatSignedMoney(null)).toBe('—')
  })

  it('dates this year without the year', () => {
    expect(shortDate('2026-03-02', '2026-12-15')).toBe('3/2')
    expect(shortDate('2025-12-31', '2026-12-15')).toBe('2025/12/31')
  })

  it('writes the dates in a store message as the screens do', () => {
    expect(readableMessage('2026-12-15 賣出 5,000 股，但當時只持有 0 股', '2026-12-15')).toBe(
      '12/15 賣出 5,000 股，但當時只持有 0 股',
    )
    expect(readableMessage('2025-03-02 賣出', '2026-12-15')).toBe('2025/3/2 賣出')
  })

  it('names the day figure by the session it is from', () => {
    expect(dayLabel('2026-12-15', '2026-12-15')).toBe('今日')
    expect(dayLabel('2026-12-11', '2026-12-12')).toBe('12/11')
  })

  it('counts calendar days across a month', () => {
    expect(daysBetween('2026-11-30', '2026-12-15')).toBe(15)
    expect(daysBetween('2026-12-15', '2026-12-15')).toBe(0)
  })
})

const split = (date: string, ratio: number): PositionAdjustment => ({ date, side: 'adjust', ratio })

describe('splits and capital reductions (ADR 0020「分割與減資」)', () => {
  it('dates a closed position by its last trade, not a split recorded after it', () => {
    const holding: Holding = {
      id: ETF,
      trades: [buy('2025-03-03', 1000, 190), sell('2025-05-02', 1000, 200), split('2025-06-18', 4)],
    }
    expect(positionRow(holding, input({})).closedOn).toBe('2025-05-02')
  })

  it('counts a capital reduction’s gain or write-off as realized, as the year totals do', () => {
    // 1,000 shares costing 10,000; a reduction to nothing returning 12 a share: 2,000 above cost.
    const refunded: Holding = {
      id: TSMC,
      trades: [
        buy('2025-03-03', 1000, 10),
        { date: '2025-06-18', side: 'adjust', ratio: 0, cashPerShare: 12 },
      ],
    }
    const row = positionRow(refunded, input({}))
    expect(row.realized).toBe(2000)
    expect(row.realized).toBe(
      yearTotals(refunded.trades, row.ledger).reduce((s, y) => s + y.realized, 0),
    )
    // Reduced to nothing with nothing returned: the whole cost is lost.
    const wiped: Holding = {
      id: TSMC,
      trades: [buy('2025-03-03', 1000, 10), { date: '2025-06-18', side: 'adjust', ratio: 0 }],
    }
    expect(positionRow(wiped, input({})).realized).toBe(-10_000)
  })

  it('still lists a holding left with only a split, so it can be found and deleted', () => {
    const holding: Holding = { id: ETF, trades: [split('2025-06-18', 4)] }
    expect(positionRow(holding, input({})).closedOn).toBe('2025-06-18')
  })

  it('does not fetch payouts for an old closed position because of a recent split', () => {
    const holdings: Holding[] = [
      { id: ETF, trades: [buy('2023-03-03', 1000, 100), sell('2023-04-03', 1000, 110)] },
    ]
    expect(payoutsNeeded(holdings, '2026-12-15', false)).toEqual([])
    const withSplit = [
      { ...holdings[0]!, trades: [...holdings[0]!.trades, split('2026-06-18', 4)] },
    ]
    expect(payoutsNeeded(withSplit, '2026-12-15', false)).toEqual([])
  })

  describe('suggestsMissingSplit', () => {
    // 0050 bought at 190 before its 1-for-4 split, now 50: a 74 % "loss" when the split is left out.
    const before: Holding = { id: ETF, trades: [buy('2025-03-03', 1000, 190)] }
    const now = quote(ETF, 50, 50, '2026-12-15')

    it('asks when the loss is half or more and no split is recorded', () => {
      expect(suggestsMissingSplit(positionRow(before, input({ quote: now })))).toBe(true)
    })

    it('does not ask once a split is recorded, or for a smaller loss', () => {
      // A reduction recorded and still down over half: the record is the user's answer.
      const recorded: Holding = { ...before, trades: [...before.trades, split('2025-06-18', 0.9)] }
      const row = positionRow(recorded, input({ quote: now }))
      expect(row.state === 'ok' && (row.value?.return ?? 0) < -0.5).toBe(true)
      expect(suggestsMissingSplit(row)).toBe(false)
      const smaller = quote(ETF, 120, 120, '2026-12-15')
      expect(suggestsMissingSplit(positionRow(before, input({ quote: smaller })))).toBe(false)
    })

    it('does not ask without figures (no quote, payouts loading)', () => {
      expect(suggestsMissingSplit(positionRow(before, input({})))).toBe(false)
      expect(
        suggestsMissingSplit(positionRow(before, input({ quote: now, payouts: undefined }))),
      ).toBe(false)
    })
  })
})

const paidOn = (exDate: string, payDate: string, perShare: number): DividendPayout => ({
  ...cashDividend(exDate, perShare),
  cash: { amount: perShare, exDate, payDate, recoveryDays: null, recoveryExpired: false },
})

describe('unpaidDividends', () => {
  const holding: Holding = { id: TSMC, trades: [buy('2026-01-05', 1000, 500)] }

  it('sums the income not yet paid by the year it is paid in', () => {
    const payouts = [
      paidOn('2026-06-11', '2026-07-09', 5),
      // Ex in December, paid in January: next year's row is all promise.
      paidOn('2026-12-10', '2027-01-07', 7),
    ]
    const { ledger } = positionRow(holding, input({ payouts, today: '2026-12-15' }))
    expect(unpaidDividends(ledger, '2026-12-15')).toEqual(new Map([['2027', 7000]]))
    // Once paid, nothing is pending.
    expect(unpaidDividends(ledger, '2027-01-07').size).toBe(0)
  })

  it('leaves out what lowered the cost: it is not in the year’s dividends either', () => {
    const payouts = [paidOn('2026-12-10', '2027-01-07', 7)]
    const { ledger } = positionRow(
      holding,
      input({ payouts, settings: { ...settings, cashDividends: 'reduce-cost' } }),
    )
    expect(unpaidDividends(ledger, '2026-12-15').size).toBe(0)
  })
})
