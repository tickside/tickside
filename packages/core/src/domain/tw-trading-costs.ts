import { parseInstrumentId, type InstrumentId } from './instrument'
import { isTaiwanSecurity } from './market-day'

/**
 * Taiwan stock trading costs (ADR 0020): the broker's commission and the securities transaction
 * tax. They give the defaults a trade is entered with and the estimate of selling now; a recorded
 * trade keeps the amounts it was entered with, so a later change of rule never rewrites history.
 */

/** The statutory commission ceiling, 0.1425 % of the amount, before the broker's discount. */
export const COMMISSION_RATE = 0.001425

/** One board lot (一張) of Taiwan stock. */
export const BOARD_LOT = 1000

export interface FeeSchedule {
  /** The broker's discount on the commission: `1` for none, `0.28` for 2.8 折. */
  discount: number
  /** The minimum commission of a board-lot order, in NT$. */
  minFee: number
  /**
   * The minimum of an odd-lot order (under a board lot). [Assumption] Brokers differ (NT$1 to 20),
   * hence a setting of its own.
   */
  minFeeOddLot: number
}

export const DEFAULT_FEES: FeeSchedule = { discount: 1, minFee: 20, minFeeOddLot: 20 }

// Products of a rate and an amount land a hair under a whole number (826.5 → 826.4999…), so the
// floor gets this much slack: far below a cent, far above the float error.
const EPSILON = 1e-6

/**
 * `max(minimum, floor(amount × 0.1425 % × discount))`. [Inference] Most brokers round down to
 * the dollar; the statement is what counts, and a trade's fee can be edited. An order under a board
 * lot takes the odd-lot minimum. Nothing is charged on a zero amount.
 */
export function commission(amount: number, shares: number, fees: FeeSchedule): number {
  if (amount <= 0) return 0
  const minimum = shares < BOARD_LOT ? fees.minFeeOddLot : fees.minFee
  return Math.max(minimum, Math.floor(amount * COMMISSION_RATE * fees.discount + EPSILON))
}

/**
 * What the transaction tax rate depends on. `null`: a security these rules do not cover (ADR
 * 0020「範圍」): indices, non-Taiwan ids, and the other Taiwan securities taxed as "other
 * securities" at 0.1 % (ETNs 020xxx, REITs 01xxxT, TDRs 91xx, warrants), left out for now.
 */
export type TaxKind = 'stock' | 'etf' | 'bond-etf' | 'active-bond-etf'

/**
 * Stocks are four digits not starting `0` or `91` (TDRs), with an optional letter (preferred
 * shares, 2881A); ETFs are the `00` codes (as `isEtf`). Bond ETFs end in `B` (00679B), active ones
 * in `D` (00981D); leveraged and inverse bond ETFs end in `L`/`R` and are taxed as any ETF. These
 * are how TWSE and TPEx assign codes; nothing checks them against each listing.
 */
export function taxKind(id: InstrumentId): TaxKind | null {
  const { code } = parseInstrumentId(id)
  if (!isTaiwanSecurity(id)) return null
  if (code.startsWith('00')) {
    if (code.endsWith('B')) return 'bond-etf'
    return code.endsWith('D') ? 'active-bond-etf' : 'etf'
  }
  return /^[1-9]\d{3}[A-Z]?$/.test(code) && !code.startsWith('91') ? 'stock' : null
}

/**
 * The commission of selling `shares` at `price` in the orders it takes: board lots and the odd
 * shares are separate orders (separate sessions), each with its own minimum.
 */
export function sellCommission(shares: number, price: number, fees: FeeSchedule): number {
  const odd = shares % BOARD_LOT
  const lots = shares - odd
  return commission(lots * price, lots, fees) + commission(odd * price, odd, fees)
}

/** A rate that applies from `from` through `to` (inclusive, `YYYY-MM-DD`); open ends unbounded. */
interface Period {
  rate: number
  from?: string
  to?: string
}

/**
 * Rates by kind, the first period covering the trade date wins. Sources (checked 2026-12-22):
 *
 * - Stocks 0.3 %; day trades (現股當沖) halved to 0.15 % since 2017-04-28, extended through
 *   2027-12-31 (the third extension, passed 2024-12-31).
 * - ETFs 0.1 %. [Inference] Day trades are not halved: the halving covers 股票, and the financial
 *   press says so; the Ministry of Finance's own text was not read.
 * - Bond ETFs exempt 2017-01-01 through 2036-12-31, active ones only from 2027-01-01; never the
 *   leveraged and inverse ones. The extension passed its third reading on 2026-12-22 (證券交易稅
 *   條例 §2-1, from press reports; the promulgated text was not read).
 */
const TAX_RATES: Record<TaxKind, { normal: Period[]; dayTrade?: Period[] }> = {
  stock: {
    normal: [{ rate: 0.003 }],
    dayTrade: [{ rate: 0.0015, from: '2017-04-28', to: '2027-12-31' }],
  },
  etf: { normal: [{ rate: 0.001 }] },
  'bond-etf': {
    normal: [{ rate: 0, from: '2017-01-01', to: '2036-12-31' }, { rate: 0.001 }],
  },
  'active-bond-etf': {
    normal: [{ rate: 0, from: '2027-01-01', to: '2036-12-31' }, { rate: 0.001 }],
  },
}

const covers = (period: Period, date: string) =>
  (period.from === undefined || date >= period.from) &&
  (period.to === undefined || date <= period.to)

/** The transaction tax rate of selling `id` on `date` (`YYYY-MM-DD`); 0 for non-Taiwan ids. */
export function transactionTaxRate(
  id: InstrumentId,
  date: string,
  { dayTrade = false }: { dayTrade?: boolean } = {},
): number {
  const kind = taxKind(id)
  if (!kind) return 0
  const rates = TAX_RATES[kind]
  const special = dayTrade ? rates.dayTrade?.find((period) => covers(period, date)) : undefined
  return (special ?? rates.normal.find((period) => covers(period, date)))?.rate ?? 0
}

/** `floor(amount × rate)`, the tax on a sale of `amount` NT$. */
export function transactionTax(
  id: InstrumentId,
  amount: number,
  date: string,
  options: { dayTrade?: boolean } = {},
): number {
  if (amount <= 0) return 0
  return Math.floor(amount * transactionTaxRate(id, date, options) + EPSILON)
}
