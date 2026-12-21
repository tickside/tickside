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
  /** The source's place for this stock (1 = first), or null when it does not say. */
  rank: number | null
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
  /** Places skipped before `entries[0]`: 0 when the list starts at first place. */
  offset: number
  /**
   * Where the places after `entries` start, or null when the list has ended. Not `offset` plus
   * the entries: a row that could not be read (ADR 0022) or a stock listed twice takes a place.
   */
  nextOffset: number | null
  /**
   * How many places the source ranks in all, or null when it does not say. Not a constant: Yahoo
   * ranks 100 for one market and up to several hundred, varying through the day, for both.
   */
  total: number | null
}
