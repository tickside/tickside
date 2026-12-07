import type { FuturesPosition } from './chips'

export type OptionRight = 'call' | 'put'

/**
 * Institutional positions in TAIEX options (TXO), calls and puts apart. `openLong` / `openShort` are
 * the buyers' and sellers' open interest; values are NT$ premiums, not notional.
 */
export interface OptionsInstitutional {
  date: string
  call: Record<'foreign' | 'trust' | 'dealer', FuturesPosition>
  put: Record<'foreign' | 'trust' | 'dealer', FuturesPosition>
}

/** One TXO series' end of day (regular session), from TAIFEX's daily market report. */
export interface OptionSeries {
  /** TAIFEX's expiry code: `202612` (monthly), `202612W2` (Wednesday weekly), `202612F2` (Friday). */
  expiry: string
  /** Last trading day, `YYYY-MM-DD`. */
  expiryDate: string
  strike: number
  right: OptionRight
  /** Contracts (口). */
  openInterest: number
  volume: number
  settlement: number | null
}

export interface OptionsDaily {
  date: string
  series: OptionSeries[]
}
