import { describe, expect, it } from 'vitest'

import type { DividendPayout } from '../domain/fundamentals'
import type { PositionRecord, PositionTrade } from '../domain/position'
import { DEFAULT_FEES } from '../domain/tw-trading-costs'

import { lotsOf, realizedInRange, replayPosition, valuePosition, yearTotals } from './positions'

const buy = (date: string, shares: number, price: number, fee: number): PositionTrade => ({
  date,
  side: 'buy',
  shares,
  price,
  fee,
  tax: 0,
})
const sell = (date: string, shares: number, price: number, fee: number, tax: number) =>
  ({ date, side: 'sell', shares, price, fee, tax }) satisfies PositionTrade

function payout(
  cash: { amount: number; exDate: string; payDate?: string } | null,
  stock: { amount: number; exDate: string } | null = null,
  upcoming = false,
): DividendPayout {
  return {
    fiscalYear: '2025',
    period: 'FY',
    upcoming,
    cash: cash && {
      amount: cash.amount,
      exDate: cash.exDate,
      payDate: cash.payDate ?? null,
      recoveryDays: null,
      recoveryExpired: false,
    },
    stock: stock && { amount: stock.amount, exDate: stock.exDate, payDate: null },
    previousClose: null,
    cashYield: null,
  }
}

describe('replayPosition: average cost', () => {
  it('averages buys with their fees in, and a sell realizes against that average', () => {
    const trades = [
      buy('2026-03-02', 1000, 100, 142),
      buy('2026-04-01', 1000, 110, 156),
      sell('2026-05-04', 500, 120, 85, 180),
    ]
    const ledger = replayPosition(trades)
    // Cost 100,142 + 110,156 = 210,298 for 2000 shares; the sell carries a quarter of it.
    expect(ledger.sales).toEqual([
      {
        index: 2,
        date: '2026-05-04',
        shares: 500,
        proceeds: 60_000,
        fee: 85,
        tax: 180,
        basis: 52_574.5,
        gain: 60_000 - 85 - 180 - 52_574.5,
      },
    ])
    expect(ledger.shares).toBe(1500)
    expect(ledger.cost).toBeCloseTo(157_723.5, 6)
    expect(ledger.averageCost).toBeCloseTo(105.149, 6) // unchanged by the sell
    expect(ledger.openedOn).toBe('2026-03-02')
    expect(ledger.oversold).toBeNull()
  })

  it('starts a new run, cost and holding date after the position goes flat', () => {
    const ledger = replayPosition([
      buy('2026-03-02', 1000, 100, 142),
      sell('2026-03-10', 1000, 90, 128, 270),
      buy('2026-06-01', 2000, 50, 142),
    ])
    expect(ledger.sales[0]!.gain).toBe(90_000 - 128 - 270 - 100_142)
    expect(ledger.shares).toBe(2000)
    expect(ledger.cost).toBe(100_142)
    expect(ledger.averageCost).toBe(50.071)
    expect(ledger.openedOn).toBe('2026-06-01')
  })

  it('stops at the first sell of more than is held, and says where', () => {
    const ledger = replayPosition([
      buy('2026-03-02', 1000, 100, 142),
      sell('2026-03-03', 1500, 101, 20, 450),
      sell('2026-03-04', 100, 101, 20, 30),
    ])
    expect(ledger.oversold).toEqual({ index: 1, date: '2026-03-03', held: 1000, selling: 1500 })
    expect(ledger.sales).toEqual([])
    expect(ledger.shares).toBe(1000)
  })

  it('replays same-day trades in their recorded order, whatever order the days come in', () => {
    const ledger = replayPosition([
      buy('2026-03-03', 1000, 100, 20),
      sell('2026-03-03', 1000, 102, 20, 153),
      buy('2026-03-02', 1000, 99, 20),
    ])
    expect(ledger.oversold).toBeNull()
    expect(ledger.sales).toHaveLength(1)
    // Sold out of 2000 shares averaging (99,020 + 100,020) / 2000.
    expect(ledger.sales[0]!.basis).toBe(99_520)
    expect(ledger.shares).toBe(1000)
  })
})

describe('replayPosition: dividends', () => {
  it('pays on the shares held the evening before the ex date, not those bought on it', () => {
    const ledger = replayPosition(
      [buy('2026-06-11', 1000, 100, 142), buy('2026-06-12', 1000, 100, 142)],
      { payouts: [payout({ amount: 5, exDate: '2026-06-12', payDate: '2026-07-10' })] },
    )
    expect(ledger.dividends).toEqual([
      {
        kind: 'cash',
        exDate: '2026-06-12',
        payDate: '2026-07-10',
        sharesHeld: 1000,
        perShare: 5,
        amount: 5000,
        reducedCost: 0,
      },
    ])
    expect(ledger.cost).toBe(200_284) // income: cost untouched
  })

  it('lowers the cost instead when cash dividends reduce cost', () => {
    const ledger = replayPosition([buy('2026-06-11', 1000, 100, 142)], {
      payouts: [payout({ amount: 5, exDate: '2026-06-12' })],
      cashDividends: 'reduce-cost',
    })
    expect(ledger.cost).toBe(95_142)
    expect(ledger.dividends[0]).toMatchObject({ amount: 5000, reducedCost: 5000 })
  })

  it('adds stock dividend shares at no cost, dropping fractions', () => {
    // 1 NT$ of par per share on 1505 shares: 150.5 new shares → 150.
    const ledger = replayPosition([buy('2026-06-01', 1505, 100, 214)], {
      payouts: [payout(null, { amount: 1, exDate: '2026-08-03' })],
    })
    expect(ledger.dividends).toEqual([
      expect.objectContaining({ kind: 'stock', sharesHeld: 1505, shares: 150 }),
    ])
    expect(ledger.shares).toBe(1655)
    expect(ledger.cost).toBe(150_714)
  })

  it('ignores payouts before an opening position, while flat, and still to come', () => {
    const ledger = replayPosition(
      [
        { ...buy('2026-07-01', 1000, 80, 0), opening: true },
        sell('2026-09-01', 1000, 90, 128, 270),
      ],
      {
        payouts: [
          payout({ amount: 3, exDate: '2026-06-15' }),
          payout({ amount: 3, exDate: '2026-10-15' }),
          payout({ amount: 3, exDate: '2026-12-20' }, null, true),
        ],
      },
    )
    expect(ledger.dividends).toEqual([])
  })

  it('counts a payout part only once its own ex date has come', () => {
    // Cash went ex in July, the stock goes ex in September: not `upcoming`, yet half ahead.
    const trades = [buy('2026-06-01', 1000, 30, 20)]
    const payouts = [
      payout({ amount: 1, exDate: '2026-07-01' }, { amount: 0.5, exDate: '2026-09-25' }),
    ]
    const before = replayPosition(trades, { payouts, today: '2026-08-15' })
    expect(before.dividends.map((receipt) => receipt.kind)).toEqual(['cash'])
    expect(before.shares).toBe(1000)
    const after = replayPosition(trades, { payouts, today: '2026-09-25' })
    expect(after.dividends.map((receipt) => receipt.kind)).toEqual(['cash', 'stock'])
    expect(after.shares).toBe(1050)
  })
})

describe('replayPosition: splits and capital reductions', () => {
  it('multiplies the shares on the split day, before its trades, keeping the cost', () => {
    // 0050: bought at 180 before the 1-for-4 split; the dividend before it is per old share.
    const records: PositionRecord[] = [
      buy('2025-03-03', 1000, 180, 256),
      { date: '2025-06-18', side: 'adjust', ratio: 4 },
      sell('2025-06-18', 1000, 47.5, 67, 47),
    ]
    const ledger = replayPosition(records, {
      payouts: [
        payout({ amount: 2.7, exDate: '2025-01-17' }),
        payout({ amount: 0.36, exDate: '2025-07-21' }),
      ],
    })
    expect(ledger.adjustments).toEqual([
      {
        index: 1,
        date: '2025-06-18',
        ratio: 4,
        cashPerShare: 0,
        sharesBefore: 1000,
        sharesAfter: 4000,
        cashReturned: 0,
        gain: 0,
      },
    ])
    // The sell on the split day is in new shares: a quarter of the cost goes with it.
    expect(ledger.sales[0]!.basis).toBe(180_256 / 4)
    expect(ledger.shares).toBe(3000)
    expect(ledger.averageCost).toBeCloseTo(180_256 / 4000, 9)
    // The dividend after the split is per new share, on the new shares.
    expect(ledger.dividends.map((d) => d.kind === 'cash' && [d.sharesHeld, d.amount])).toEqual([
      [3000, 1080],
    ])
  })

  it('reduces the shares and takes returned cash off the cost, dropping fractions', () => {
    // A 15 % cash capital reduction returning 1.5 per old share on 1005 shares at 40.
    const ledger = replayPosition([
      buy('2026-01-05', 1005, 40, 57),
      { date: '2026-09-01', side: 'adjust', ratio: 0.85, cashPerShare: 1.5 },
    ])
    expect(ledger.shares).toBe(854) // 854.25
    expect(ledger.cost).toBe(40_257 - 1507) // 1507.5 returned, rounded down
    expect(ledger.adjustments[0]).toMatchObject({
      sharesBefore: 1005,
      sharesAfter: 854,
      cashReturned: 1507,
    })
  })

  it('ignores an adjustment while nothing is held, and lets a sell use the new shares', () => {
    const records: PositionRecord[] = [
      { date: '2025-06-18', side: 'adjust', ratio: 4 },
      buy('2025-07-01', 1000, 50, 71),
    ]
    expect(replayPosition(records).adjustments).toEqual([])
    const split: PositionRecord[] = [
      buy('2025-03-03', 1000, 180, 256),
      { date: '2025-06-18', side: 'adjust', ratio: 4 },
      sell('2025-07-01', 4000, 50, 285, 200),
    ]
    expect(replayPosition(split).oversold).toBeNull()
    expect(replayPosition(split).shares).toBe(0)
  })

  it('realizes cash returned beyond the cost, and the cost left when no share remains', () => {
    // 1000 shares at 1, 5 returned per share: 1000 lowers the cost to 0, 4000 is a gain.
    const beyond: PositionRecord[] = [
      buy('2026-01-05', 1000, 1, 0),
      { date: '2026-09-01', side: 'adjust', ratio: 0.8, cashPerShare: 5 },
    ]
    const ledger = replayPosition(beyond)
    expect(ledger.adjustments[0]).toMatchObject({ cashReturned: 1000, gain: 4000 })
    expect(ledger.cost).toBe(0)
    expect(yearTotals(beyond, ledger)[0]!.realized).toBe(4000)
    // 5 shares cut to a tenth: none left, the cost written off.
    const gone = replayPosition([
      buy('2026-01-05', 5, 100, 1),
      { date: '2026-09-01', side: 'adjust', ratio: 0.1 },
    ])
    expect(gone.shares).toBe(0)
    expect(gone.adjustments[0]!.gain).toBe(-501)
  })

  it('leaves the adjustment out of today and of the year totals', () => {
    const records: PositionRecord[] = [
      buy('2026-12-01', 1000, 180, 256),
      { date: '2026-12-15', side: 'adjust', ratio: 4 },
    ]
    const ledger = replayPosition(records)
    // On the split day the previous close is the new shares' reference (45 for 180).
    const value = valuePosition(
      'tse:0050',
      ledger,
      records,
      { price: 46, prevClose: 45 },
      '2026-12-15',
      DEFAULT_FEES,
    )
    expect(value.today).toBe(4000)
    expect(yearTotals(records, ledger)).toEqual([
      { year: '2026', realized: 0, dividends: 0, fees: 256, taxes: 0 },
    ])
  })
})

describe('valuePosition', () => {
  const held = replayPosition([buy('2026-12-01', 1000, 100, 142)])

  it('nets the estimated selling costs out of the unrealized gain', () => {
    const value = valuePosition(
      'tse:2330',
      held,
      [buy('2026-12-01', 1000, 100, 142)],
      { price: 110, prevClose: 108 },
      '2026-12-15',
      DEFAULT_FEES,
    )
    // 110,000 − fee 156 (156.75) − tax 330 − cost 100,142.
    expect(value).toEqual({
      marketValue: 110_000,
      sellFee: 156,
      sellTax: 330,
      unrealized: 9372,
      return: 9372 / 100_142,
      today: 2000,
    })
  })

  it("counts today's buys from their price and their fee", () => {
    const trades = [buy('2026-12-01', 1000, 100, 142), buy('2026-12-15', 1000, 109, 155)]
    const ledger = replayPosition(trades)
    const value = valuePosition(
      'tse:2330',
      ledger,
      trades,
      { price: 110, prevClose: 108 },
      '2026-12-15',
      DEFAULT_FEES,
    )
    // Carried: (110 − 108) × 1000; bought: (110 − 109) × 1000 − 155.
    expect(value.today).toBe(2000 + 845)
  })

  it("counts today's sells by what they fetched, net of fee and tax", () => {
    const trades = [buy('2026-12-01', 1000, 100, 142), sell('2026-12-15', 500, 111, 79, 166)]
    const ledger = replayPosition(trades)
    const value = valuePosition(
      'tse:2330',
      ledger,
      trades,
      { price: 110, prevClose: 108 },
      '2026-12-15',
      DEFAULT_FEES,
    )
    // Kept: (110 − 108) × 500; sold: (111 − 108) × 500 − 79 − 166.
    expect(value.today).toBe(1000 + 1255)
  })

  it('counts an opening position entered today from the previous close, not from its cost', () => {
    // Bought long ago at 500, brought in today: today is (1000 − 990) × 1000, not 500,000.
    const trades: PositionTrade[] = [{ ...buy('2026-12-15', 1000, 500, 0), opening: true }]
    const value = valuePosition(
      'tse:2330',
      replayPosition(trades),
      trades,
      { price: 1000, prevClose: 990 },
      '2026-12-15',
      DEFAULT_FEES,
    )
    expect(value.today).toBe(10_000)
  })

  it('estimates the sell fee as a board-lot order and an odd-lot order, each with its minimum', () => {
    const ledger = replayPosition([buy('2026-12-01', 1010, 10, 20)])
    const value = valuePosition(
      'tse:2330',
      ledger,
      [],
      { price: 10, prevClose: 10 },
      '2026-12-15',
      { discount: 1, minFee: 20, minFeeOddLot: 1 },
    )
    // 10,000 → 20 (14.25 under the minimum); 100 → 1 (0.14 under the odd-lot minimum).
    expect(value.sellFee).toBe(21)
  })

  it('has no return without a cost, and nothing to sell when flat', () => {
    const value = valuePosition(
      'tse:2330',
      { shares: 0, cost: 0 },
      [],
      { price: 110, prevClose: 108 },
      '2026-12-15',
      DEFAULT_FEES,
    )
    expect(value).toMatchObject({ marketValue: 0, sellFee: 0, sellTax: 0, return: null, today: 0 })
  })
})

describe('yearTotals', () => {
  it('does not count a dividend that lowered the cost as income too', () => {
    // 5 NT$ lowers the cost to 95,000; selling at 100 then gains the 5,000 — once.
    const trades = [buy('2026-03-02', 1000, 100, 0), sell('2026-09-01', 1000, 100, 0, 0)]
    const ledger = replayPosition(trades, {
      payouts: [payout({ amount: 5, exDate: '2026-06-12', payDate: '2026-07-10' })],
      cashDividends: 'reduce-cost',
    })
    expect(yearTotals(trades, ledger)).toEqual([
      { year: '2026', realized: 5000, dividends: 0, fees: 0, taxes: 0 },
    ])
  })

  it('sums gains by sale date, dividends by pay date, and fees and taxes by trade date', () => {
    const trades = [
      buy('2025-11-03', 2000, 100, 285),
      sell('2025-12-01', 1000, 110, 156, 330),
      sell('2026-01-05', 1000, 90, 128, 270),
    ]
    const ledger = replayPosition(trades, {
      payouts: [payout({ amount: 2, exDate: '2025-12-10', payDate: '2026-01-08' })],
    })
    expect(yearTotals(trades, ledger)).toEqual([
      {
        year: '2026',
        realized: 90_000 - 128 - 270 - 100_142.5,
        dividends: 2000,
        fees: 128,
        taxes: 270,
      },
      {
        year: '2025',
        realized: 110_000 - 156 - 330 - 100_142.5,
        dividends: 0,
        fees: 441,
        taxes: 330,
      },
    ])
  })
})

describe('realizedInRange', () => {
  const trades: PositionRecord[] = [
    buy('2025-11-03', 2000, 100, 285),
    sell('2025-12-01', 1000, 110, 156, 330),
    sell('2026-01-05', 1000, 90, 128, 270),
  ]
  // Ex in December, paid in January: it belongs to January.
  const ledger = replayPosition(trades, {
    payouts: [payout({ amount: 2, exDate: '2025-12-10', payDate: '2026-01-08' })],
  })

  it('counts sales on their date and dividends on their pay date, bounds inclusive', () => {
    const december = realizedInRange(ledger, { from: '2025-12-01', to: '2025-12-31' })
    expect(december.sales.map((sale) => sale.date)).toEqual(['2025-12-01'])
    expect(december.dividends).toEqual([])
    expect(december.realized).toBe(110_000 - 156 - 330 - 100_142.5)

    const january = realizedInRange(ledger, { from: '2026-01-05', to: '2026-01-08' })
    expect(january.sales.map((sale) => sale.date)).toEqual(['2026-01-05'])
    expect(january.dividendIncome).toBe(2000)
    expect(january.fees).toBe(128)
    expect(january.taxes).toBe(270)
    expect(january.proceeds).toBe(90_000)

    expect(realizedInRange(ledger, { from: '2026-01-06', to: '2026-01-07' }).sales).toEqual([])
  })

  it('agrees with yearTotals over a calendar year', () => {
    for (const year of yearTotals(trades, ledger)) {
      const range = realizedInRange(ledger, {
        from: `${year.year}-01-01`,
        to: `${year.year}-12-31`,
      })
      expect([range.realized, range.dividendIncome]).toEqual([year.realized, year.dividends])
    }
  })

  it('returns over the sales alone, and counts what an adjustment realized in the gains', () => {
    // 1,000 held at 100,000; one sold for 110,000; the rest reduced to nothing (written off).
    const records: PositionRecord[] = [
      buy('2026-01-05', 2000, 100, 0),
      sell('2026-02-02', 1000, 110, 0, 0),
      { date: '2026-03-02', side: 'adjust', ratio: 0 },
    ]
    const range = realizedInRange(replayPosition(records))
    expect(range.salesGain).toBe(10_000)
    expect(range.salesBasis).toBe(100_000)
    expect(range.adjustments.map((adjustment) => adjustment.gain)).toEqual([-100_000])
    expect(range.realized).toBe(-90_000)
  })

  it('leaves out stock dividends and the part of a cash dividend that lowered the cost', () => {
    const records = [buy('2026-03-02', 1000, 100, 0)]
    const reduced = replayPosition(records, {
      payouts: [
        payout(
          { amount: 5, exDate: '2026-06-12', payDate: '2026-07-10' },
          {
            amount: 1,
            exDate: '2026-06-12',
          },
        ),
      ],
      cashDividends: 'reduce-cost',
    })
    expect(realizedInRange(reduced).dividends).toEqual([])
    expect(realizedInRange(reduced).dividendIncome).toBe(0)
  })
})

it('lotsOf splits board lots and odd shares', () => {
  expect(lotsOf(1500)).toEqual({ lots: 1, odd: 500 })
  expect(lotsOf(999)).toEqual({ lots: 0, odd: 999 })
})
