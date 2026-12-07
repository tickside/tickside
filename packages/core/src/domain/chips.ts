/**
 * Post-close positioning data (籌碼). Dates are the trading day the data describes
 * (`YYYY-MM-DD`, Taipei), not the day it was published.
 */

/** Amounts in NT$ (元). */
export interface Flow {
  buy: number
  sell: number
  net: number
}

/** TWSE-listed trading by the three institutional investor groups, whole market (BFI82U). */
export interface InstitutionalTotals {
  date: string
  /** 外資及陸資，不含外資自營商. */
  foreign: Flow
  /** 外資自營商. */
  foreignDealer: Flow
  /** 投信. */
  trust: Flow
  /** 自營商自行買賣. */
  dealerSelf: Flow
  /** 自營商避險. */
  dealerHedge: Flow
  total: Flow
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
