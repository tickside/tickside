import type { DividendPayout } from '../domain/fundamentals'
import type { InstrumentId } from '../domain/instrument'
import type {
  CashDividendMode,
  PositionAdjustment,
  PositionRecord,
  PositionTrade,
} from '../domain/position'
import {
  BOARD_LOT,
  sellCommission,
  transactionTax,
  type FeeSchedule,
} from '../domain/tw-trading-costs'

/**
 * A position replayed from its trades and the company's dividends (ADR 0020「計算口徑」):
 * moving average cost with the buy commission in it, realized gains on each sell, dividends
 * worked out from the shares held the evening before each ex date.
 */

/** One sell's outcome. */
export interface RealizedSale {
  /** Index of the sell in the trades given. */
  index: number
  date: string
  shares: number
  proceeds: number
  fee: number
  tax: number
  /** The cost the shares sold carried (average cost × shares). */
  basis: number
  /** proceeds − fee − tax − basis. */
  gain: number
}

/** A dividend worked out from the payouts and the shares held before its ex date. */
export type DividendReceipt =
  | {
      kind: 'cash'
      exDate: string
      payDate: string | null
      /** Shares held the evening before the ex date. */
      sharesHeld: number
      perShare: number
      /** Before the NHI supplementary premium and the bank fee, which are not deducted. */
      amount: number
      /** The part that lowered the cost (`reduce-cost`); the rest is income. */
      reducedCost: number
    }
  | {
      kind: 'stock'
      exDate: string
      payDate: string | null
      sharesHeld: number
      /** NT$ of par value per share; 10 is one new share per share held. */
      perShare: number
      /** New shares, at zero cost. Fractions are dropped. */
      shares: number
    }

/** A split, par-value change or capital reduction as it applied to the position. */
export interface AppliedAdjustment {
  /** Index of the adjustment in the records given. */
  index: number
  date: string
  ratio: number
  cashPerShare: number
  sharesBefore: number
  /** sharesBefore × ratio, fractions dropped. */
  sharesAfter: number
  /** Cash returned (cash capital reduction), taken off the cost; never more than the cost. */
  cashReturned: number
  /**
   * What the adjustment realized: cash returned beyond the cost (a gain), less the cost left
   * when no whole share remains (a loss: the fractions are cashed out at a price not recorded).
   */
  gain: number
}

/** The first sell that sells more than is held: the trades are not a valid history. */
export interface OversoldTrade {
  index: number
  date: string
  held: number
  selling: number
}

export interface PositionLedger {
  shares: number
  /** Total cost of the shares held, buy commissions in. 0 when flat. */
  cost: number
  /** cost ÷ shares; `null` when flat. */
  averageCost: number | null
  /**
   * First buy of the current run (since the position was last flat); `null` when flat. For an
   * opening position this is the date it was entered with, so holding days count from then.
   */
  openedOn: string | null
  sales: RealizedSale[]
  dividends: DividendReceipt[]
  /** Adjustments that applied (one made while nothing was held is skipped). */
  adjustments: AppliedAdjustment[]
  /** Set when the history is invalid; replay stopped there. */
  oversold: OversoldTrade | null
}

type Event =
  | { kind: 'trade'; date: string; trade: PositionTrade; index: number }
  | { kind: 'adjust'; date: string; adjustment: PositionAdjustment; index: number }
  | { kind: 'cash'; date: string; payout: DividendPayout; perShare: number }
  | { kind: 'stock'; date: string; payout: DividendPayout; perShare: number }

// See tw-trading-costs: rates times amounts land a hair under whole numbers.
const EPSILON = 1e-6

function eventsOf(
  records: readonly PositionRecord[],
  payouts: readonly DividendPayout[],
  today: string | undefined,
): Event[] {
  const events: Event[] = records.map((record, index) =>
    record.side === 'adjust'
      ? { kind: 'adjust', date: record.date, adjustment: record, index }
      : { kind: 'trade', date: record.date, trade: record, index },
  )
  // `upcoming` goes by a payout's first ex date: its stock part can still be ahead (2881 went ex
  // the cash in July and the stock in September), so each part is checked against today too.
  const due = (date: string) => today === undefined || date <= today
  for (const payout of payouts) {
    if (payout.upcoming) continue
    if (payout.cash && payout.cash.amount > 0 && due(payout.cash.exDate)) {
      events.push({ kind: 'cash', date: payout.cash.exDate, payout, perShare: payout.cash.amount })
    }
    if (payout.stock && payout.stock.amount > 0 && due(payout.stock.exDate)) {
      events.push({
        kind: 'stock',
        date: payout.stock.exDate,
        payout,
        perShare: payout.stock.amount,
      })
    }
  }
  // A dividend belongs to the shares held before its ex date: on that date it comes before the
  // day's trades. Trades keep their recorded order (stable sort).
  // An adjustment takes effect as the day opens, before its trades (which are in new shares).
  const rank = (event: Event) => (event.kind === 'trade' ? 2 : event.kind === 'adjust' ? 1 : 0)
  return events.toSorted((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b))
}

export interface ReplayOptions {
  /** The company's payouts (`fetchFundamentals`); none when not known (yet). */
  payouts?: readonly DividendPayout[]
  cashDividends?: CashDividendMode
  /** `YYYY-MM-DD`, Taipei: ex dates after it are not counted yet. */
  today?: string
}

/**
 * Replays `records` (any order; same-day trades keep their order) with the dividends of
 * `payouts`. On a date, dividends going ex come first, then adjustments, then trades. An opening
 * trade counts no dividend before its date: its cost is already what it is.
 */
export function replayPosition(
  records: readonly PositionRecord[],
  { payouts = [], cashDividends = 'income', today }: ReplayOptions = {},
): PositionLedger {
  let shares = 0
  let cost = 0
  let openedOn: string | null = null
  const sales: RealizedSale[] = []
  const dividends: DividendReceipt[] = []
  const adjustments: AppliedAdjustment[] = []

  for (const event of eventsOf(records, payouts, today)) {
    if (event.kind === 'adjust') {
      // Nothing held: the record says nothing about this position.
      if (shares === 0) continue
      const { ratio, cashPerShare = 0 } = event.adjustment
      const after = Math.floor(shares * ratio + EPSILON)
      const cash = Math.floor(shares * cashPerShare + EPSILON)
      const returned = Math.min(cash, cost)
      const writtenOff = after === 0 ? cost - returned : 0
      adjustments.push({
        index: event.index,
        date: event.date,
        ratio,
        cashPerShare,
        sharesBefore: shares,
        sharesAfter: after,
        cashReturned: returned,
        gain: cash - returned - writtenOff,
      })
      shares = after
      cost = shares === 0 ? 0 : cost - returned
      if (shares === 0) openedOn = null
      continue
    }
    if (event.kind === 'cash') {
      if (shares === 0) continue
      const amount = Math.floor(shares * event.perShare + EPSILON)
      const reducedCost = cashDividends === 'reduce-cost' ? Math.min(amount, cost) : 0
      cost -= reducedCost
      dividends.push({
        kind: 'cash',
        exDate: event.date,
        payDate: event.payout.cash?.payDate ?? null,
        sharesHeld: shares,
        perShare: event.perShare,
        amount,
        reducedCost,
      })
      continue
    }
    if (event.kind === 'stock') {
      if (shares === 0) continue
      const added = Math.floor((shares * event.perShare) / 10 + EPSILON)
      dividends.push({
        kind: 'stock',
        exDate: event.date,
        payDate: event.payout.stock?.payDate ?? null,
        sharesHeld: shares,
        perShare: event.perShare,
        shares: added,
      })
      shares += added
      continue
    }
    const { trade, index } = event
    if (trade.side === 'buy') {
      if (shares === 0) openedOn = trade.date
      shares += trade.shares
      cost += trade.shares * trade.price + trade.fee
      continue
    }
    if (trade.shares > shares) {
      const oversold = { index, date: trade.date, held: shares, selling: trade.shares }
      return { ...summary(shares, cost, openedOn), sales, dividends, adjustments, oversold }
    }
    const basis = (cost * trade.shares) / shares
    const proceeds = trade.shares * trade.price
    sales.push({
      index,
      date: trade.date,
      shares: trade.shares,
      proceeds,
      fee: trade.fee,
      tax: trade.tax,
      basis,
      gain: proceeds - trade.fee - trade.tax - basis,
    })
    shares -= trade.shares
    cost = shares === 0 ? 0 : cost - basis
    if (shares === 0) openedOn = null
  }
  return { ...summary(shares, cost, openedOn), sales, dividends, adjustments, oversold: null }
}

function summary(shares: number, cost: number, openedOn: string | null) {
  return { shares, cost, averageCost: shares > 0 ? cost / shares : null, openedOn }
}

export interface PositionValue {
  marketValue: number
  /** What selling everything now would cost, by today's rules and the fee schedule. */
  sellFee: number
  sellTax: number
  /** marketValue − sellFee − sellTax − cost. */
  unrealized: number
  /** unrealized ÷ cost; `null` at zero cost (e.g. dividends took it all). */
  return: number | null
  /**
   * The change since the previous close of what the position is worth plus the cash its trades
   * today brought in or took out: carried shares move from the previous close, today's buys
   * from their price, today's sells count what they fetched net of fees and tax. An opening
   * position counts as carried even when entered today. A dividend going ex today is not in it
   * (the previous close is then the ex reference).
   */
  today: number
}

/**
 * Values a ledger at `price`. `today` (`YYYY-MM-DD`, Taipei) picks today's trades and the tax
 * rule; `prevClose` is the quote's previous close (the ex reference on an ex date).
 */
export function valuePosition(
  id: InstrumentId,
  ledger: Pick<PositionLedger, 'shares' | 'cost'>,
  records: readonly PositionRecord[],
  quote: { price: number; prevClose: number },
  today: string,
  fees: FeeSchedule,
): PositionValue {
  const marketValue = ledger.shares * quote.price
  const sellFee = sellCommission(ledger.shares, quote.price, fees)
  const sellTax = transactionTax(id, marketValue, today)
  const unrealized = marketValue - sellFee - sellTax - ledger.cost
  let carried = ledger.shares
  let cashFlow = 0
  for (const trade of records) {
    // An adjustment changes no worth: on its day the previous close is the new shares' reference.
    if (trade.side === 'adjust') continue
    // An opening position entered today was held before today: it moves from the previous close
    // like any carried shares (its price is a cost, not today's trade).
    if (trade.date !== today || trade.opening) continue
    const amount = trade.shares * trade.price
    if (trade.side === 'buy') {
      carried -= trade.shares
      cashFlow -= amount + trade.fee
    } else {
      carried += trade.shares
      cashFlow += amount - trade.fee - trade.tax
    }
  }
  return {
    marketValue,
    sellFee,
    sellTax,
    unrealized,
    return: ledger.cost > 0 ? unrealized / ledger.cost : null,
    today: marketValue + cashFlow - carried * quote.prevClose,
  }
}

/** Board lots and odd shares, for display: 1500 → { lots: 1, odd: 500 }. */
export function lotsOf(shares: number): { lots: number; odd: number } {
  return { lots: Math.floor(shares / BOARD_LOT), odd: shares % BOARD_LOT }
}

export interface YearTotals {
  year: string
  /** Sum of the year's sales' gains, and of what adjustments realized (`AppliedAdjustment.gain`). */
  realized: number
  /**
   * Cash dividends taken as income, by pay date (ex date when the pay date is unknown), before
   * deductions. The part that lowered the cost (`reduce-cost`) is not here: it is in the gains.
   */
  dividends: number
  fees: number
  taxes: number
}

/** Realized gains, dividends and costs by calendar year, newest first. */
export function yearTotals(
  records: readonly PositionRecord[],
  ledger: Pick<PositionLedger, 'sales' | 'dividends' | 'adjustments'>,
): YearTotals[] {
  const years = new Map<string, YearTotals>()
  const of = (date: string) => {
    const year = date.slice(0, 4)
    let entry = years.get(year)
    if (!entry) {
      entry = { year, realized: 0, dividends: 0, fees: 0, taxes: 0 }
      years.set(year, entry)
    }
    return entry
  }
  for (const trade of records) {
    if (trade.side === 'adjust') continue
    const entry = of(trade.date)
    entry.fees += trade.fee
    entry.taxes += trade.tax
  }
  for (const sale of ledger.sales) of(sale.date).realized += sale.gain
  for (const adjustment of ledger.adjustments) {
    if (adjustment.gain !== 0) of(adjustment.date).realized += adjustment.gain
  }
  for (const receipt of ledger.dividends) {
    // What lowered the cost shows in the gains instead, so only the rest counts as income here.
    if (receipt.kind === 'cash') {
      of(receipt.payDate ?? receipt.exDate).dividends += receipt.amount - receipt.reducedCost
    }
  }
  return [...years.values()].toSorted((a, b) => b.year.localeCompare(a.year))
}

/** `YYYY-MM-DD` bounds, both inclusive; a missing bound is open. */
export interface DateRange {
  from?: string
  to?: string
}

/** A cash dividend counted as income: `income` is `amount − reducedCost`. */
export type CashReceipt = Extract<DividendReceipt, { kind: 'cash' }> & { income: number }

/**
 * What a position realized within a period, as a broker's 已實現損益 counts it (ADR 0020「介面」).
 * Sales and adjustments count on their date, dividends on their pay date (the ex date when the
 * pay date is unknown), as `yearTotals` does, so a calendar year here equals that year's row.
 */
export interface RealizedInRange {
  sales: RealizedSale[]
  /** Adjustments that realized something (`gain` ≠ 0). */
  adjustments: AppliedAdjustment[]
  /** Cash dividends with an income part. Stock dividends realize nothing: they add shares. */
  dividends: CashReceipt[]
  /** The sales' gains plus the adjustments': what `yearTotals` calls `realized`. */
  realized: number
  /** The sales' gains alone, over `salesBasis`: the period's return. */
  salesGain: number
  salesBasis: number
  /** The sales' proceeds, fees and taxes (the buy commissions are in `salesBasis`). */
  proceeds: number
  fees: number
  taxes: number
  dividendIncome: number
}

const sum = <T>(items: readonly T[], of: (item: T) => number) =>
  items.reduce((total, item) => total + of(item), 0)

export function realizedInRange(
  ledger: Pick<PositionLedger, 'sales' | 'dividends' | 'adjustments'>,
  { from, to }: DateRange = {},
): RealizedInRange {
  const within = (date: string) =>
    (from === undefined || date >= from) && (to === undefined || date <= to)
  const sales = ledger.sales.filter((sale) => within(sale.date))
  const adjustments = ledger.adjustments.filter(
    (adjustment) => adjustment.gain !== 0 && within(adjustment.date),
  )
  const dividends = ledger.dividends.flatMap((receipt): CashReceipt[] => {
    if (receipt.kind !== 'cash') return []
    const income = receipt.amount - receipt.reducedCost
    return income > 0 && within(receipt.payDate ?? receipt.exDate) ? [{ ...receipt, income }] : []
  })
  const salesGain = sum(sales, (sale) => sale.gain)
  return {
    sales,
    adjustments,
    dividends,
    realized: salesGain + sum(adjustments, (adjustment) => adjustment.gain),
    salesGain,
    salesBasis: sum(sales, (sale) => sale.basis),
    proceeds: sum(sales, (sale) => sale.proceeds),
    fees: sum(sales, (sale) => sale.fee),
    taxes: sum(sales, (sale) => sale.tax),
    dividendIncome: sum(dividends, (receipt) => receipt.income),
  }
}
