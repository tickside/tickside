import type { InstrumentId } from './instrument'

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

/**
 * A listed or OTC company's basic data (Yahoo `fundamental`, data-sources §13.1): who runs it,
 * what it does, and its share count. An ETF answers with its issuer's people and no shares.
 */
export interface CompanyProfile {
  /** English name. */
  nameEn: string | null
  sector: string | null
  /** `YYYY-MM-DD`. */
  founded: string | null
  /** `YYYY-MM-DD`, first listed (上市或上櫃). */
  listed: string | null
  chairman: string | null
  president: string | null
  spokesperson: string | null
  /** Main business as the company words it, line breaks kept. */
  business: string | null
  website: string | null
  address: string | null
  phone: string | null
  auditor: string | null
  /** 股務代理. */
  transferAgent: string | null
  /** Paid-in capital, TWD. */
  capital: number | null
  /** Shares issued (common), for market value and turnover. */
  shares: number | null
  /** Directors' and supervisors' holding, as a ratio. */
  directorsHolding: number | null
  /** Epoch ms of Yahoo's update. */
  updated: number | null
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

/*
 * Company history from Yahoo (data-sources §13): monthly revenue, quarterly earnings, dividends,
 * the company calendar and the P/E river. Taiwan securities only; ratios are fractions
 * (0.5971 for +59.71 %), money in NT$.
 */

/** One month's revenue as reported (consolidated where the company reports so). */
export interface MonthlyRevenue {
  /** `YYYY-MM`. */
  month: string
  revenue: number
  /** Year to date, including this month. */
  ytd: number | null
  mom: number | null
  yoy: number | null
  ytdYoy: number | null
}

/** One quarter's revenue and EPS. EPS is the quarter's own, not cumulative. */
export interface QuarterlyResult {
  /** `YYYY-Qn`. */
  quarter: string
  revenue: number | null
  revenueQoq: number | null
  revenueYoy: number | null
  eps: number | null
  epsQoq: number | null
  epsYoy: number | null
}

/**
 * One distribution: a cash dividend, a stock dividend, or both (their ex dates can differ).
 * `stock` is in NT$ per share at par (1 元 = 100 shares per 1,000), as companies announce it.
 */
export interface DividendPayout {
  /** The fiscal year it is paid from, and its period: `FY`, `H1`, `H2`, `Q1`…`Q4`. */
  fiscalYear: string
  period: string
  /** Its (first) ex date is after the day it was read: announced, not yet ex. */
  upcoming: boolean
  cash: {
    amount: number
    exDate: string
    payDate: string | null
    /**
     * Trading days until the price regained the close before the ex date (填息); `null` while
     * it has not. [Inference] `recoveryExpired` marks one Yahoo stopped counting.
     */
    recoveryDays: number | null
    recoveryExpired: boolean
  } | null
  stock: { amount: number; exDate: string; payDate: string | null } | null
  /**
   * The close on the trading day before the cash ex date. `null` while upcoming, for older years
   * the source lacks, and when the stock goes ex later than the cash: Yahoo's close is then the
   * one before the stock ex date (data-sources §13).
   */
  previousClose: number | null
  /** The cash dividend over the close before its ex date (Yahoo's figure); `null` while upcoming. */
  cashYield: number | null
}

/** Dividends summed by the year the cash is paid in, as Yahoo groups them. */
export interface DividendYear {
  year: string
  cash: number | null
  stock: number | null
  /** The year's cash over each payout's previous close, summed. */
  cashYield: number | null
}

export interface DividendHistory {
  /** Newest first. */
  payouts: DividendPayout[]
  /** Newest first. */
  years: DividendYear[]
}

/** A dated company event. Dates are `YYYY-MM-DD`, times ISO with offset. */
export type CompanyEvent =
  | {
      kind: 'dividend'
      date: string
      exDate: string | null
      payDate: string | null
      cash: number | null
      stock: number | null
    }
  | {
      kind: 'earnings-call'
      date: string
      at: string | null
      /** 國內 or 國外, as the source says. */
      scope: string | null
      place: string | null
      information: string | null
    }
  | {
      kind: 'shareholders-meeting'
      date: string
      at: string | null
      place: string | null
      /** Book closure (停止過戶), `YYYY-MM-DD`. */
      noTransfer: { from: string; to: string } | null
    }
  /** 停券: margin short selling (融券賣出) stops from this day. */
  | { kind: 'stop-lending'; date: string }
  | { kind: 'other'; date: string; label: string }

/**
 * Monthly average price against six P/E multiples of the trailing four quarters' EPS. Without a
 * positive EPS (losses, a new listing, an ETF) there are no multiples, only prices and EPS.
 */
export interface PeRiver {
  /** `YYYY-MM`, oldest first. */
  months: string[]
  avgPrice: (number | null)[]
  eps4q: (number | null)[]
  /** Ascending, e.g. 12.5 … 34.9; empty without bands. */
  multiples: number[]
  /** One price series per multiple, aligned with `months`. */
  bands: (number | null)[][]
}

/** A company's latest monthly revenue as its exchange lists it, with its industry. */
export interface CompanyMonth {
  id: InstrumentId
  name: string
  /** 產業別, named alike on both exchanges. */
  industry: string
  /** `YYYY-MM`. */
  month: string
  /** NT$. */
  revenue: number | null
  /** Ratios against the month before and the same month a year before. */
  mom: number | null
  yoy: number | null
  /** This year's so far, NT$, and against the same months of last year. */
  ytd: number | null
  ytdYoy: number | null
}

/** One company's latest quarterly report; income is of the whole year so far, as published. */
export interface CompanyReport {
  id: InstrumentId
  /** `YYYY-Qn`. */
  quarter: string
  /** Basic EPS, NT$. */
  eps: number | null
  /** Ratios to revenue; a bank or an insurer has none. */
  grossMargin: number | null
  operatingMargin: number | null
  netMargin: number | null
  /** Liabilities against assets. Not of banks and insurers, whose deposits and policies they are. */
  debtRatio: number | null
  /** Current assets against current liabilities. */
  currentRatio: number | null
}

/** One company's EPS of its last four quarters against the four before, as its P/E implies. */
export interface CompanyEarnings {
  id: InstrumentId
  /** The latest of the four, `YYYY-Qn`. */
  quarter: string
  /** NT$; `null`: a loss, which the exchanges give no figure for. */
  eps: number | null
  /** Up to the same quarter a year earlier; `null` when that is not known. */
  before: { eps: number | null } | null
  /** About as many as then: after a split or a reduction the two EPS do not compare. */
  sameShares: boolean
}
