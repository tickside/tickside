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

/** What becomes of a cash dividend. */
export type CashDividendMode =
  /** Income of its own; the average cost stays. */
  | 'income'
  /** Lowers the position's cost (and so its average). */
  | 'reduce-cost'
