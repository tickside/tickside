import type { PriceLevel } from './quote'

/**
 * Odd-lot trading (零股) for TWSE / TPEx securities, quoted in **shares**, not lots: a separate
 * order book from the board-lot one the regular `Quote` describes (data-sources.md §1.1).
 */

/** The intraday odd-lot session (盤中零股, 09:00–13:30, a call auction every minute or so). */
export interface OddLotIntraday {
  /** Last matched price; `null` before the first match. */
  price: number | null
  /** The session's reference price: the previous close. */
  prevClose: number
  /** Shares matched so far today. */
  volume: number | null
  /** Five levels; sizes in shares. */
  bids: PriceLevel[]
  asks: PriceLevel[]
  limitUp: number | null
  limitDown: number | null
  /** Epoch ms of the last update. */
  time: number
}

/** The after-hours odd-lot auction (盤後零股, a single match at 14:30). */
export interface OddLotAfterHours {
  /** The match price; `null` when nothing matched. */
  price: number | null
  /** Shares matched. */
  volume: number | null
  /** Best bid and ask left after the match. */
  bid: number | null
  ask: number | null
  /** Epoch ms of the match. */
  time: number
}
