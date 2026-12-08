/**
 * Per-instrument context beyond the live quote: intraday trade statistics, daily valuation and
 * upcoming ex-rights / ex-dividend events. Each comes from a different source and refreshes at
 * its own pace (queries/fundamentals.ts).
 */

/** Intraday statistics a quote does not carry. Fields a market lacks are `null`. */
export interface QuoteExtras {
  /** Volume-weighted average price of today's trades. */
  avgPrice: number | null
  /** 內盤 / 外盤: volume traded at the bid (selling) / at the ask (buying), in the venue's unit. */
  inside: number | null
  outside: number | null
  /** Traded value in the quote currency. */
  turnover: number | null
  sector: string | null
  /** Futures open interest (口). */
  openInterest: number | null
  /** US stocks: trailing EPS and P/E, market cap (currency units), 52-week range. */
  eps: number | null
  pe: number | null
  marketCap: number | null
  high52: number | null
  low52: number | null
  /**
   * The previous trading day's volume in the quote's unit (lots for Taiwan stocks, contracts for
   * futures). Futures count the night session toward the next trading day, so during the night
   * session this is today's day session. `null` for indices.
   */
  prevVolume: number | null
  /** Headline indices: how many stocks are up, down… (漲跌家數). */
  breadth: MarketBreadth | null
  /** Headline indices and futures: cumulative orders and trades this session (委買委賣). */
  orderFlow: OrderFlow | null
}

/**
 * Cumulative order statistics for a whole market (an index) or a futures contract, this
 * session: the 委買／委賣筆數與張數 traders read as demand against supply. Volumes are lots (張)
 * for indices and contracts (口) for futures; each futures session counts on its own.
 * Field meanings follow Yahoo's names (`bidCount`, `bidVolumeK`…), cross-checked against TWSE's
 * MI_5MINS in magnitude only (docs/research/core-surfaces-frontier.md §2.1).
 */
export interface OrderFlow {
  bidOrders: number
  askOrders: number
  bidVolume: number
  askVolume: number
  /** Trades (成交筆數); Yahoo leaves it empty for futures. */
  trades: number | null
  tradedVolume: number | null
}

export interface MarketBreadth {
  up: number
  limitUp: number
  down: number
  limitDown: number
  unchanged: number
  /** Stocks without a trade yet today. */
  noTrade: number
  /**
   * Stocks whose only orders are bids at limit-up (鎖漲停), or asks at limit-down (鎖跌停).
   * Inferred from Yahoo's `onlyBidLimitCount` / `onlyAskLimitCount`: 16 of 19 limit-ups on
   * 2026-12-08. Not a subset of `limitUp` / `limitDown`: that day TPEx had 6 locked down but 4
   * limit-down, inferred to include stocks with no trade yet (no price to count as limit-down).
   * `null` when Yahoo omits them.
   */
  lockedLimitUp: number | null
  lockedLimitDown: number | null
}

/** Exchange-published valuation, computed on the previous close (`date`, `YYYY-MM-DD`). */
export interface Valuation {
  pe: number | null
  /** Ratio, e.g. 0.0095 for 0.95 %. */
  dividendYield: number | null
  pb: number | null
  date: string
}

/** An announced ex-rights / ex-dividend date. Amounts are per share; `null` when not set yet. */
export interface ExRightsEvent {
  date: string
  cashDividend: number | null
  /** Stock dividend in shares per share (0.024 = 24 shares per 1,000). */
  stockDividend: number | null
  /** Rights offering (現金增資): shares offered per share held, and the price when published. */
  subscription: { ratio: number; price: number | null } | null
}

/** Events on or after `today` (both `YYYY-MM-DD`), soonest first. */
export function upcomingEvents(events: readonly ExRightsEvent[], today: string): ExRightsEvent[] {
  return events
    .filter((event) => event.date >= today)
    .toSorted((a, b) => (a.date < b.date ? -1 : 1))
}

/** 除息 / 除權 / 除權息 label of an event. */
export function exRightsLabel(event: ExRightsEvent): string {
  const cash = (event.cashDividend ?? 0) > 0
  const rights = (event.stockDividend ?? 0) > 0 || event.subscription !== null
  if (cash && rights) return '除權息'
  return rights ? '除權' : '除息'
}
