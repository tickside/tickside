/**
 * Post-close positioning data (籌碼). Dates are the trading day the data describes
 * (`YYYY-MM-DD`, Taipei), not the day it was published.
 */

/** Buy, sell and net; each use states its unit (NT$ for market totals, lots for stocks). */
export interface Flow {
  buy: number
  sell: number
  net: number
}

/**
 * Whole-market trading by the three institutional investor groups on one listing market (TWSE
 * BFI82U, TPEx insti/summary), NT$. The reports changed over the years (data-sources §BFI82U),
 * so the finer rows are `null` where a report did not have them.
 */
export interface InstitutionalFlows {
  /** 外資及陸資 (外資 before 2012); without 外資自營商 once that is reported apart. */
  foreign: Flow
  /**
   * 外資自營商, reported apart since about 2017-12; `null` before. Already included in the dealer
   * rows and left out of `total`, as the reports say: never add it to the other groups.
   */
  foreignDealer: Flow | null
  /** 投信. */
  trust: Flow
  /** 自營商: the two rows below summed, or the single row older reports have. */
  dealer: Flow
  /** 自營商自行買賣 and 自營商避險, split since about 2014-12; `null` before. */
  dealerSelf: Flow | null
  dealerHedge: Flow | null
  /** foreign + trust + dealer. */
  total: Flow
}

/** One trading day. */
export interface InstitutionalTotals extends InstitutionalFlows {
  date: string
}

/** A week's or a month's sum, as the exchange reports it. */
export interface InstitutionalSpan extends InstitutionalFlows {
  period: 'w' | 'm'
  /** First and last calendar day the exchange says the sum covers. */
  from: string
  to: string
}

/** One institutional group's position in one futures contract, in contracts (口) unless noted. */
export interface FuturesPosition {
  /** Long minus short traded today. */
  tradedNet: number
  openLong: number
  openShort: number
  openNet: number
  /** Contract value of the net open interest, NT$. */
  openNetValue: number
}

/** TAIFEX's daily institutional positions for one contract, e.g. `臺股期貨` (TX). */
export interface FuturesInstitutional {
  date: string
  /** TAIFEX's own contract name. */
  contract: string
  /** 外資及陸資. */
  foreign: FuturesPosition
  trust: FuturesPosition
  dealer: FuturesPosition
}

/** TAIEX options put/call, whole market. Ratios are ratios (0.579), not percent. */
export interface PutCallRatio {
  date: string
  putVolume: number
  callVolume: number
  volumeRatio: number
  putOpenInterest: number
  callOpenInterest: number
  openInterestRatio: number
}

/** One stock's institutional trading on one day, in lots (張). */
export interface StockInstitutionalDay {
  date: string
  /** 外資：Yahoo's figure equals TWSE T86 外陸資（不含外資自營商）when 外資自營商 is zero. */
  foreign: Flow
  trust: Flow
  /** 自營商, own trading and hedging together. */
  dealer: Flow
  total: Flow
  /** Foreign ownership as a ratio of issued shares (0.6756). */
  foreignHolding: number | null
}

/** One stock's margin, short and securities-lending balances on one day, in lots (張). */
export interface StockMarginDay {
  date: string
  /** 融資：buy, sell, cash repayment (現償), balance and the next day's limit. */
  margin: { buy: number; sell: number; repay: number; balance: number; limit: number }
  /** 融券：buy to cover (回補), short sell, repayment in stock (現券償還), balance, limit. */
  short: { buy: number; sell: number; repay: number; balance: number; limit: number }
  /** 資券互抵 (day-trade offset). */
  offset: number
  /** 借券賣出：sold, returned, balance. */
  lending: { sell: number; repay: number; balance: number }
}

/**
 * TDCC shareholding distribution (集保戶股權分散表) for one security and one week. Levels 1–15 are
 * TDCC's holding brackets in shares: 1 is 1–999, 2 is 1,000–5,000 … 12 is 400,001–600,000,
 * 15 is over 1,000,000 (more than 1,000 lots).
 */
export interface ShareholderDistribution {
  /** The week's data date (a Friday, or the last trading day of the week). */
  date: string
  levels: { level: number; holders: number; shares: number; ratio: number }[]
  totalHolders: number
  totalShares: number
}

/**
 * One week of Yahoo's holder statistics (data-sources §7.3). Ratios are 0–1; any field may be
 * `null`: ETFs have no major-holder figures, and Yahoo skips some weeks.
 */
export interface HolderWeek {
  /** The week's last trading day, as Yahoo labels it; TDCC labels its last business day. */
  date: string
  /** Holders of more than 1,000 lots (TDCC level 15). */
  majorHolders: number | null
  majorRatio: number | null
  foreignRatio: number | null
  /** 董監持股比例. */
  directorRatio: number | null
}

/** One broker branch's trading in one stock on one day, in lots (張). */
export interface BrokerFlow {
  /** Branch name as Yahoo shows it, e.g. `凱基台北`; there is no branch code. */
  name: string
  buy: number
  sell: number
  /** buy − sell. */
  net: number
}

/**
 * Yahoo's 主力進出 for one stock and day: the 15 branches with the largest net buying and the 15
 * with the largest net selling. Branches outside those 30 are not visible.
 */
export interface StockBrokerDay {
  date: string
  /** Largest net buyers first. */
  topBuyers: BrokerFlow[]
  /** Largest net sellers first (most negative `net`). */
  topSellers: BrokerFlow[]
  /** Net of the 15 top buyers plus the 15 top sellers: positive when the buyers outweigh. */
  net: number
}
