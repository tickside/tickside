import { describe, expect, it } from 'vitest'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionRecord, PositionTrade } from '@tickside/core/domain/position'

import {
  cashOf,
  defaultDayTrade,
  defaultFee,
  defaultTax,
  discountFrom,
  discountText,
  kindOf,
  sharesFrom,
  taxRateLabel,
  tradeOf,
  type TradeFields,
} from './trade-form'

const TSMC = 'tse:2330' as InstrumentId
const ETF = 'tse:0050' as InstrumentId
/** An active bond ETF: 0.1 % through 2026, exempt from 2027. */
const ACTIVE_BOND_ETF = 'otc:00981D' as InstrumentId
const fees = { discount: 0.28, minFee: 20, minFeeOddLot: 1 }

describe('sharesFrom: 張 and 股', () => {
  it('adds board lots and odd shares, empty counting as none', () => {
    expect(sharesFrom('2', '500')).toBe(2500)
    expect(sharesFrom('', '30')).toBe(30)
    expect(sharesFrom('3', '')).toBe(3000)
    expect(sharesFrom('1,000', '')).toBe(1_000_000)
    expect(sharesFrom('', '')).toBe(0)
  })

  it('refuses what is not a whole, non-negative count', () => {
    expect(sharesFrom('1.5', '')).toBeNull()
    expect(sharesFrom('', '-3')).toBeNull()
    expect(sharesFrom('two', '')).toBeNull()
  })
})

describe('defaults of a trade’s fee and tax', () => {
  it('discounts the commission and keeps the board-lot or odd-lot minimum', () => {
    // 100,000 × 0.1425% × 0.28 = 39.9 → 39.
    expect(defaultFee('buy', 1000, 100, fees)).toBe(39)
    // 10,000 × 0.1425% × 0.28 = 3.99 → 3, under the board-lot minimum of 20.
    expect(defaultFee('sell', 1000, 10, fees)).toBe(20)
    // An odd lot takes its own minimum (1 here).
    expect(defaultFee('buy', 100, 10, fees)).toBe(1)
  })

  it('estimates a sell of lots and odd shares as two orders, each with its minimum', () => {
    // 1,500 shares at 10: 1,000 → max(20, 3) = 20, 500 → max(1, 1) = 1; one order would be 20.
    expect(defaultFee('sell', 1500, 10, fees)).toBe(21)
    // A buy stays one order.
    expect(defaultFee('buy', 1500, 10, fees)).toBe(20)
  })

  it('charges no fee on an opening position: its cost has it', () => {
    expect(defaultFee('opening', 1000, 100, fees)).toBe(0)
  })

  it('taxes sells only, by the kind of security and the day-trade rate', () => {
    expect(defaultTax(TSMC, 'buy', 1000, 100, '2026-12-15', false)).toBe(0)
    expect(defaultTax(TSMC, 'sell', 1000, 100, '2026-12-15', false)).toBe(300)
    expect(defaultTax(TSMC, 'sell', 1000, 100, '2026-12-15', true)).toBe(150)
    // ETF day trades are not halved.
    expect(defaultTax(ETF, 'sell', 1000, 100, '2026-12-15', true)).toBe(100)
  })

  it('takes the rate of the trade’s own date', () => {
    expect(defaultTax(ACTIVE_BOND_ETF, 'sell', 1000, 30, '2026-12-31', false)).toBe(30)
    expect(defaultTax(ACTIVE_BOND_ETF, 'sell', 1000, 30, '2027-01-04', false)).toBe(0)
    expect(taxRateLabel(ACTIVE_BOND_ETF, '2026-12-31', false)).toBe('0.1%')
    expect(taxRateLabel(ACTIVE_BOND_ETF, '2027-01-04', false)).toBe('免徵')
    expect(taxRateLabel(TSMC, '2026-12-15', true)).toBe('0.15%')
    expect(taxRateLabel(TSMC, '2026-12-15', false)).toBe('0.3%')
  })
})

describe('kindOf', () => {
  it('tells a split apart from the trades', () => {
    expect(kindOf({ date: '2025-06-18', side: 'adjust', ratio: 4 })).toBe('adjust')
    expect(
      kindOf({
        date: '2025-06-18',
        side: 'buy',
        shares: 1,
        price: 1,
        fee: 0,
        tax: 0,
        opening: true,
      }),
    ).toBe('opening')
    expect(kindOf({ date: '2025-06-18', side: 'sell', shares: 1, price: 1, fee: 0, tax: 0 })).toBe(
      'sell',
    )
  })
})

describe('defaultDayTrade', () => {
  const trades: PositionTrade[] = [
    { date: '2026-12-10', side: 'buy', shares: 1000, price: 100, fee: 20, tax: 0, opening: true },
    { date: '2026-12-15', side: 'buy', shares: 1000, price: 100, fee: 20, tax: 0 },
  ]

  it('starts a sell as a day trade when bought the same day', () => {
    expect(defaultDayTrade(trades, '2026-12-15', 1000)).toBe(true)
    expect(defaultDayTrade(trades, '2026-12-14', 1000)).toBe(false)
  })

  it('does not count an opening position, held before', () => {
    expect(defaultDayTrade(trades, '2026-12-10', 1000)).toBe(false)
  })

  it('does not count the trade being edited', () => {
    expect(defaultDayTrade(trades, '2026-12-15', 1000, 1)).toBe(false)
  })

  it('needs the day’s buys to cover the sell', () => {
    // 1,000 bought today, 1,000 more held from before: selling 2,000 is not all a day trade.
    expect(defaultDayTrade(trades, '2026-12-15', 2000)).toBe(false)
    expect(defaultDayTrade(trades, '2026-12-15', 600)).toBe(true)
  })

  it('takes off the day’s earlier sells, not the later ones', () => {
    const day: PositionTrade[] = [
      ...trades,
      { date: '2026-12-15', side: 'sell', shares: 600, price: 101, fee: 20, tax: 90 },
      { date: '2026-12-15', side: 'sell', shares: 400, price: 102, fee: 20, tax: 60 },
    ]
    // A new sell comes after both: the day's 1,000 are already sold.
    expect(defaultDayTrade(day, '2026-12-15', 100)).toBe(false)
    // Editing the first sell: only the buy is before it (the later 400 do not count).
    expect(defaultDayTrade(day, '2026-12-15', 1000, 2)).toBe(true)
    // Editing the second: 1,000 − 600 = 400 left.
    expect(defaultDayTrade(day, '2026-12-15', 400, 3)).toBe(true)
    expect(defaultDayTrade(day, '2026-12-15', 500, 3)).toBe(false)
  })

  it('passes over a split that day: the day’s trades are all in new shares', () => {
    const day: PositionRecord[] = [
      trades[0]!,
      { date: '2026-12-15', side: 'adjust', ratio: 4 },
      trades[1]!,
    ]
    expect(defaultDayTrade(day, '2026-12-15', 1000)).toBe(true)
    // Editing the buy after the split: no other buy that day.
    expect(defaultDayTrade(day, '2026-12-15', 1000, 2)).toBe(false)
  })
})

describe('discount field (折)', () => {
  it('reads 2.8 as a 0.28 discount and an empty field as none', () => {
    expect(discountFrom('2.8')).toBe(0.28)
    expect(discountFrom('')).toBe(1)
    expect(discountFrom('10')).toBe(1)
    expect(discountText(0.28)).toBe('2.8')
    expect(discountText(1)).toBe('')
  })

  it('refuses a discount that is not one', () => {
    expect(discountFrom('0')).toBeNull()
    expect(discountFrom('11')).toBeNull()
    expect(discountFrom('x')).toBeNull()
  })
})

describe('tradeOf: what the form saves', () => {
  const fields: TradeFields = {
    kind: 'buy',
    date: '2026-12-15',
    shares: 1500,
    price: 100,
    fee: 213,
    tax: 99,
    dayTrade: true,
    note: '  加碼  ',
  }

  it('keeps a buy’s fee, drops tax and the day-trade mark, trims the note', () => {
    expect(tradeOf(fields)).toEqual({
      date: '2026-12-15',
      side: 'buy',
      shares: 1500,
      price: 100,
      fee: 213,
      tax: 0,
      note: '加碼',
    })
  })

  it('saves an opening position as a buy without fee', () => {
    expect(tradeOf({ ...fields, kind: 'opening', note: '' })).toEqual({
      date: '2026-12-15',
      side: 'buy',
      shares: 1500,
      price: 100,
      fee: 0,
      tax: 0,
      opening: true,
    })
  })

  it('saves a sell with its tax and day-trade mark', () => {
    const trade = tradeOf({ ...fields, kind: 'sell' })
    expect(trade).toMatchObject({ side: 'sell', fee: 213, tax: 99, dayTrade: true })
    expect(cashOf(trade)).toBe(150_000 - 213 - 99)
  })

  it('counts what a buy paid, fee in', () => {
    expect(cashOf(tradeOf(fields))).toBe(150_213)
    expect(cashOf(tradeOf({ ...fields, kind: 'opening' }))).toBe(150_000)
  })
})
