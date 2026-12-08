import type { InstrumentId } from './instrument'

/** The rankings Yahoo publishes for TWSE / TPEx stocks (data-sources.md §9.1). */
export type RankingKind =
  | 'gainers'
  | 'losers'
  | 'volume'
  | 'turnover'
  | 'amplitude'
  | 'foreign'
  | 'trust'
  | 'dealer'

/** Listed (TWSE), OTC (TPEx), or both in one list. */
export type RankingMarket = 'tse' | 'otc' | 'all'

export interface RankEntry {
  id: InstrumentId
  name: string
  price: number | null
  /** Ratio, e.g. 0.1 for +10 %. */
  changeRatio: number | null
  change: number | null
  /** Lots (張). */
  volume: number | null
  /** TWD. */
  turnover: number | null
  /** Day range over the previous close, as a ratio. */
  amplitude: number | null
  /** Institutional net buy in lots (張); institutional rankings only. */
  netBuy: number | null
  limitUp: boolean
  limitDown: boolean
  /** Hit the limit earlier today and has since left it (漲停打開 / 跌停打開). */
  limitUpOpened: boolean
  limitDownOpened: boolean
}

export interface Ranking {
  entries: RankEntry[]
  /** When the ranking was computed (epoch ms); institutional rankings are the previous session's. */
  asOf: number
}
