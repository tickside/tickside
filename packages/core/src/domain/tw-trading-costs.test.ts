import { describe, expect, it } from 'vitest'

import { TAIEX } from './instrument'
import {
  commission,
  DEFAULT_FEES,
  taxKind,
  transactionTax,
  transactionTaxRate,
} from './tw-trading-costs'

describe('commission', () => {
  it('is 0.1425 % rounded down, with the board-lot minimum', () => {
    expect(commission(580_500, 1000, DEFAULT_FEES)).toBe(827) // 827.21
    expect(commission(580_000, 1000, DEFAULT_FEES)).toBe(826) // exactly 826.5
    expect(commission(5_000, 1000, DEFAULT_FEES)).toBe(20)
    expect(commission(0, 0, DEFAULT_FEES)).toBe(0)
  })

  it('applies the discount without float error turning a whole number down', () => {
    // 1,000,000 × 0.001425 × 0.28 is 398.99999999999994 in floating point.
    expect(commission(1_000_000, 1000, { ...DEFAULT_FEES, discount: 0.28 })).toBe(399)
  })

  it('takes the odd-lot minimum under a board lot', () => {
    const fees = { discount: 0.28, minFee: 20, minFeeOddLot: 1 }
    expect(commission(5_000, 100, fees)).toBe(1)
    expect(commission(5_000, 1000, fees)).toBe(20)
  })
})

describe('transaction tax', () => {
  it('tells stocks, ETFs and bond ETFs apart, and nothing else is Taiwan stock', () => {
    expect(taxKind('tse:2330')).toBe('stock')
    expect(taxKind('otc:6488')).toBe('stock')
    expect(taxKind('tse:0050')).toBe('etf')
    expect(taxKind('tse:00981A')).toBe('etf')
    expect(taxKind('otc:00679B')).toBe('bond-etf')
    expect(taxKind('otc:00981D')).toBe('active-bond-etf')
    expect(taxKind('otc:00688L')).toBe('etf') // leveraged and inverse bond ETFs are taxed
    expect(taxKind('otc:00689R')).toBe('etf')
    expect(taxKind('tse:2881A')).toBe('stock') // preferred shares are stock
    // Taxed as other securities (0.1 %), outside these rules: ETN, REIT, TDR, warrant.
    expect(taxKind('tse:020020')).toBeNull()
    expect(taxKind('tse:01001T')).toBeNull()
    expect(taxKind('tse:9105')).toBeNull()
    expect(taxKind('tse:910861')).toBeNull()
    expect(taxKind('tse:030001')).toBeNull()
    expect(taxKind(TAIEX)).toBeNull()
    expect(taxKind('us:AAPL')).toBeNull()
    expect(taxKind('fut:WTX&')).toBeNull()
  })

  it('halves stocks for day trades only within the period, never ETFs', () => {
    expect(transactionTaxRate('tse:2330', '2026-12-15')).toBe(0.003)
    expect(transactionTaxRate('tse:2330', '2026-12-15', { dayTrade: true })).toBe(0.0015)
    expect(transactionTaxRate('tse:2330', '2027-12-31', { dayTrade: true })).toBe(0.0015)
    expect(transactionTaxRate('tse:2330', '2028-01-03', { dayTrade: true })).toBe(0.003)
    expect(transactionTaxRate('tse:2330', '2017-04-27', { dayTrade: true })).toBe(0.003)
    expect(transactionTaxRate('tse:0050', '2026-12-15', { dayTrade: true })).toBe(0.001)
  })

  it('exempts bond ETFs through 2036, across the 2026 extension, and charges 0.1 % after', () => {
    expect(transactionTaxRate('otc:00679B', '2016-12-30')).toBe(0.001)
    expect(transactionTaxRate('otc:00679B', '2026-12-31')).toBe(0)
    expect(transactionTaxRate('otc:00679B', '2027-01-04')).toBe(0)
    expect(transactionTaxRate('otc:00679B', '2036-12-31')).toBe(0)
    expect(transactionTaxRate('otc:00679B', '2037-01-02')).toBe(0.001)
  })

  it('exempts active bond ETFs only from 2027, and never leveraged or inverse ones', () => {
    expect(transactionTaxRate('otc:00981D', '2026-12-31')).toBe(0.001)
    expect(transactionTaxRate('otc:00981D', '2027-01-01')).toBe(0)
    expect(transactionTaxRate('otc:00981D', '2036-12-31')).toBe(0)
    expect(transactionTaxRate('otc:00981D', '2037-01-02')).toBe(0.001)
    expect(transactionTaxRate('otc:00688L', '2027-01-04')).toBe(0.001)
    expect(transactionTaxRate('otc:00689R', '2027-01-04')).toBe(0.001)
  })

  it('rounds the tax down to the dollar', () => {
    expect(transactionTax('tse:2330', 580_500, '2026-12-15')).toBe(1741) // 1741.5
    expect(transactionTax('tse:0050', 0, '2026-12-15')).toBe(0)
    expect(transactionTax('us:AAPL', 10_000, '2026-12-15')).toBe(0)
  })
})
