/**
 * Intraday trade detail of a Taiwan security from Yahoo (data-sources §15): the volume traded at
 * each price, and the time and sales. Volumes are in lots (張).
 */

/**
 * Trading summed over 5 seconds, not each trade: Yahoo lists one row per 5-second span that had
 * trades (2330 makes about 3,000 a day). A row shows one price although the span may have traded
 * at several: some prices of the day's volume profile appear in no row, and the volume per price
 * does not add up the same (2026-12-11, data-sources §15). [Inferred] the opening auction is the
 * 09:00:05 row and the closing auction the 13:30:00 row.
 */
export interface TradeSnapshot {
  /** Epoch ms of Yahoo's row; rows are 5 seconds apart, so it identifies the row within a day. */
  time: number
  /** One price for the span; [inferred] its last trade, not verified. */
  price: number
  /** Against the day's reference price: the previous close, or the ex-rights reference. */
  change: number | null
  /** Lots traded in the span. */
  volume: number
}

export interface TradeSnapshotPage {
  /** Newest first; a page holds 30. */
  snapshots: TradeSnapshot[]
  /** Rows the day has so far. */
  total: number
  /**
   * The offset of the next (older) page, or `null` on the last. Offsets count from the newest row,
   * so during the session a later page overlaps the earlier one by the rows added in between.
   */
  nextOffset: number | null
}

/** Volume at one price (`from === to`) or over a price range. */
export interface VolumeBin {
  from: number
  to: number
  volume: number
}

export type VolumeProfilePeriod = 'day' | 'quarter'

export interface VolumeProfile {
  period: VolumeProfilePeriod
  /** The trading day it covers (Taipei, `YYYY-MM-DD`); a quarter ends on it. */
  date: string
  /**
   * Highest price first. `day`: every price traded, live during the session. `quarter`: ten
   * ranges over about three months.
   */
  bins: VolumeBin[]
  /** Yahoo's support and resistance prices; only the quarter has them. */
  support: number | null
  resistance: number | null
}
