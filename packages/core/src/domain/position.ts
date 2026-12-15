/**
 * A position kept as its trades (ADR 0020): Taiwan cash equities, long only. The user's own
 * records; what they mean is computed in `compute/positions.ts`.
 */

/** One buy or sell, as recorded. Amounts are NT$, `shares` counts shares (a board lot is 1000). */
export interface PositionTrade {
  /** `YYYY-MM-DD`, Taipei. */
  date: string
  side: 'buy' | 'sell'
  shares: number
  /** Per share. For an opening position, the cost per share, fees already in it. */
  price: number
  /** The commission actually charged (defaults from `commission`, editable to the statement). */
  fee: number
  /** The transaction tax actually charged; 0 on a buy. */
  tax: number
  /** An opening position: shares and cost per share brought in rather than traded here. */
  opening?: true
  /** A day trade's sell, which takes the day-trade tax rate by default. */
  dayTrade?: true
  note?: string
}

/**
 * A change to the shares themselves (ADR 0020「分割與減資」): a split or a par-value change
 * (每 1 股變成 4 股), or a capital reduction (每 1 股剩 0.85 股), possibly returning cash per old
 * share (現金減資). Recorded by the user on the day the new shares start trading; trades that day
 * are in new shares.
 */
export interface PositionAdjustment {
  /** `YYYY-MM-DD`, Taipei: the first trading day in the new shares. */
  date: string
  side: 'adjust'
  /** New shares per old share: 4 for 1 拆 4, 0.85 for a 15 % reduction. Fractions are dropped. */
  ratio: number
  /** NT$ returned per old share (a cash capital reduction); lowers the cost. Absent when none. */
  cashPerShare?: number
  note?: string
}

/** What a holding is kept as: its trades and adjustments, by date. */
export type PositionRecord = PositionTrade | PositionAdjustment

export const isTrade = (record: PositionRecord): record is PositionTrade => record.side !== 'adjust'

/** What becomes of a cash dividend. */
export type CashDividendMode =
  /** Income of its own; the average cost stays. */
  | 'income'
  /** Lowers the position's cost (and so its average). */
  | 'reduce-cost'
