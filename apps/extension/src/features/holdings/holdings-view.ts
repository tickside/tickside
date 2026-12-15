import {
  lotsOf,
  realizedInRange,
  replayPosition,
  valuePosition,
  type AppliedAdjustment,
  type CashReceipt,
  type DateRange,
  type PositionLedger,
  type PositionValue,
  type RealizedInRange,
  type RealizedSale,
} from '@tickside/core/compute/positions'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import { parseInstrumentId, type InstrumentId } from '@tickside/core/domain/instrument'
import { isTrade } from '@tickside/core/domain/position'
import { taipeiDate } from '@tickside/core/domain/market'
import type { Quote } from '@tickside/core/domain/quote'
import { roundToTick, tickSize } from '@tickside/core/domain/tick'

import type { Holding, HoldingsSettings } from '@/domain/holdings'
import { formatSigned } from '@/ui/format'

/**
 * What the holdings screens show (ADR 0020), as pure functions over core's position maths. The
 * figures are the ones the holding alerts judge (`compute/alert-metrics.ts` `holdingReturn`):
 * replayed with the company's payouts, valued at today's rules, and nothing when the trades do
 * not add up, so a closed position never looks open.
 */

/**
 * Payouts as the screen holds them: absent while the first answer is on its way, `null` when it
 * failed. Either way the position has no figures: the background judges nothing then either
 * (shares from a stock dividend, or cost lowered by cash dividends, would be missing).
 */
export type PayoutsState = readonly DividendPayout[] | null | undefined

/**
 * - `ok`: the figures stand.
 * - `pending`: the payouts are still loading.
 * - `unavailable`: they could not be fetched.
 * - `mismatch`: the trades do not add up even with them (a sell of more than was held: the
 *   dividend data lacks a stock dividend, or a trade is wrong); `ledger.oversold` says where.
 */
export type RowState = 'ok' | 'pending' | 'unavailable' | 'mismatch'

export interface PositionRow {
  id: InstrumentId
  code: string
  trades: Holding['trades']
  /**
   * Replayed with the payouts when they are in, else without them: then good only for the shape
   * of the position (open or flat, how many shares as traded), never for its figures.
   */
  ledger: PositionLedger
  state: RowState
  /** The price valued at: the last trade, else the previous close (before the day's first). */
  price: number | null
  /** The quote's own move, for the price column. */
  changeRatio: number | null
  value: PositionValue | null
  /** The move of the quote's own session (`valuePosition` against that day's trades). */
  day: number | null
  /** The quote's trading day; `dayLabel` says whether that is today. */
  session: string | null
  /** Share of the priced open positions' market value. */
  weight: number | null
  /**
   * All that was realized: the sales' gains and what adjustments realized (cash returned above
   * cost, a write-off when no shares are left), as `yearTotals` counts it. `null` unless `ok`.
   */
  realized: number | null
  /** The last trade's date (not a split's), for a position that is flat. */
  closedOn: string | null
}

export interface RowInput {
  quote: Quote | undefined
  payouts: PayoutsState
  settings: HoldingsSettings
  /** `YYYY-MM-DD`, Taipei. */
  today: string
}

function stateOf(payouts: PayoutsState, ledger: PositionLedger): RowState {
  if (payouts === undefined) return 'pending'
  if (payouts === null) return 'unavailable'
  return ledger.oversold ? 'mismatch' : 'ok'
}

export function positionRow(holding: Holding, input: RowInput): PositionRow {
  const { id, trades } = holding
  const { quote, payouts, settings, today } = input
  const ledger = replayPosition(trades, {
    payouts: payouts ?? [],
    cashDividends: settings.cashDividends,
    today,
  })
  const state = stateOf(payouts, ledger)
  const price = quote ? (quote.price ?? quote.prevClose) : null
  const changeRatio =
    quote && quote.price !== null && quote.prevClose > 0
      ? (quote.price - quote.prevClose) / quote.prevClose
      : null
  const base = {
    id,
    code: parseInstrumentId(id).code,
    trades,
    ledger,
    state,
    price,
    changeRatio,
    realized:
      state === 'ok'
        ? ledger.sales.reduce((sum, sale) => sum + sale.gain, 0) +
          ledger.adjustments.reduce((sum, adjustment) => sum + adjustment.gain, 0)
        : null,
    // The last trade's: a split recorded after the sale changed nothing (nothing was held). A
    // holding left with only a split still shows (and can be deleted), dated by it.
    closedOn:
      ledger.shares === 0 && !ledger.oversold
        ? (trades.findLast(isTrade)?.date ?? trades.at(-1)?.date ?? null)
        : null,
    weight: null,
  }
  if (state !== 'ok' || ledger.shares === 0 || !quote || price === null) {
    return { ...base, value: null, day: null, session: null }
  }
  const quoted = { price, prevClose: quote.prevClose }
  const value = valuePosition(id, ledger, trades, quoted, today, settings.fees)
  // On a day the market is shut the quote is the last session's: its move belongs to that day's
  // trades, not today's (the tax rule of today still prices what selling now costs).
  // A quote without a time (`0`) is taken as today's, not 1970's.
  const session = quote.time > 0 ? taipeiDate(new Date(quote.time)) : today
  const day =
    session === today
      ? value.today
      : valuePosition(id, ledger, trades, quoted, session, settings.fees).today
  return { ...base, value, day, session }
}

/**
 * A position's cash dividends, split as `yearTotals` counts them: `income` is what counts as
 * dividends (the year rows add the same), `reducedCost` what lowered the cost instead (it shows
 * in the gains). Both before the NHI premium and the bank fee.
 */
export function dividendSums(ledger: Pick<PositionLedger, 'dividends'>) {
  let income = 0
  let reducedCost = 0
  for (const receipt of ledger.dividends) {
    if (receipt.kind !== 'cash') continue
    income += receipt.amount - receipt.reducedCost
    reducedCost += receipt.reducedCost
  }
  return { income, reducedCost }
}

/**
 * Income dividends not yet paid (a pay date after `today`), by the year `yearTotals` puts them in:
 * an ex date in December often pays in January, so a year row can be all promise.
 */
export function unpaidDividends(
  ledger: Pick<PositionLedger, 'dividends'>,
  today: string,
): Map<string, number> {
  const unpaid = new Map<string, number>()
  for (const receipt of ledger.dividends) {
    if (receipt.kind !== 'cash' || receipt.payDate === null || receipt.payDate <= today) continue
    const year = receipt.payDate.slice(0, 4)
    const income = receipt.amount - receipt.reducedCost
    if (income > 0) unpaid.set(year, (unpaid.get(year) ?? 0) + income)
  }
  return unpaid
}

/** How far down a position must be before the page asks whether a split went unrecorded. */
export const SPLIT_HINT_RETURN = -0.5

/**
 * Whether to ask about an unrecorded split (ADR 0020「分割與減資」): nothing detects one, and a
 * split left out values the shares bought before it at the new, lower price (a 1-for-4 split looks
 * like a 75 % loss). So the page asks when the loss is that large, and only while no split or
 * reduction is recorded for the holding: a real loss of half is possible, so it is a question.
 */
export function suggestsMissingSplit(row: PositionRow): boolean {
  if (row.state !== 'ok' || row.ledger.shares === 0 || row.value?.return == null) return false
  if (row.trades.some((record) => !isTrade(record))) return false
  return row.value.return <= SPLIT_HINT_RETURN
}

/** Whether a row belongs to the open list: shares held, or a history that does not add up. */
export const isOpen = (row: PositionRow) => row.ledger.shares > 0 || row.ledger.oversold !== null

/** Open first by market value (unpriced after, by cost); weights over the priced ones. */
export function openRows(rows: readonly PositionRow[]): PositionRow[] {
  const open = rows.filter(isOpen)
  const total = open.reduce((sum, row) => sum + (row.value?.marketValue ?? 0), 0)
  return open
    .map((row) => ({
      ...row,
      weight: row.value && total > 0 ? row.value.marketValue / total : null,
    }))
    .toSorted(
      (a, b) =>
        (b.value?.marketValue ?? -1) - (a.value?.marketValue ?? -1) ||
        b.ledger.cost - a.ledger.cost,
    )
}

export interface PortfolioTotals {
  /** Open positions with a value (the totals cover only these). */
  priced: number
  /** Open positions without one yet (no quote, or trades that do not add up). */
  unpriced: number
  marketValue: number
  cost: number
  unrealized: number
  /** unrealized ÷ cost of the priced positions. */
  return: number | null
  /** The move of `session`: only the priced positions whose quote is of that day. */
  day: number
  /** The latest session among the priced quotes. */
  session: string | null
  /**
   * Priced positions whose quote is of an earlier day (a stock that has not traded yet today, or
   * a stale quote): their move is of another day, so `day` leaves them out.
   */
  dayOther: number
}

/**
 * Whether a priced row's day figure is of the totals' `session` (and so in its sum); a row whose
 * quote is of an earlier day shows its own move apart.
 */
export const inDayTotal = (row: PositionRow, session: string | null) =>
  row.session !== null && row.session === session

/**
 * The open positions' sums (the 庫存 page answers "now"; what was realized is the 已實現 page's).
 */
export function portfolioTotals(rows: readonly PositionRow[]): PortfolioTotals {
  let priced = 0
  let unpriced = 0
  let marketValue = 0
  let cost = 0
  let unrealized = 0
  let session: string | null = null
  for (const row of rows) {
    if (isOpen(row) && row.value && row.session && (session === null || row.session > session)) {
      session = row.session
    }
  }
  let day = 0
  let dayOther = 0
  for (const row of rows) {
    const open = isOpen(row)
    if (open && row.value) {
      priced++
      marketValue += row.value.marketValue
      cost += row.ledger.cost
      unrealized += row.value.unrealized
      if (inDayTotal(row, session)) day += row.day ?? 0
      else dayOther++
    } else if (open) {
      unpriced++
    }
  }
  return {
    priced,
    unpriced,
    marketValue,
    cost,
    unrealized,
    return: cost > 0 ? unrealized / cost : null,
    day,
    session,
    dayOther,
  }
}

/** One position's part of a period on the 已實現 page. */
export interface RealizedHolding {
  row: PositionRow
  range: RealizedInRange
  /** Its latest sale, adjustment or dividend in the period. */
  lastOn: string
}

/** The 已實現 page (ADR 0020「介面」): a period's realized gains and dividends, every position. */
export interface RealizedSummary {
  /** Positions that realized something in the period, the most recent first. */
  holdings: RealizedHolding[]
  realized: number
  salesGain: number
  salesBasis: number
  /** salesGain ÷ salesBasis; `null` without a sale. */
  return: number | null
  proceeds: number
  fees: number
  taxes: number
  dividendIncome: number
  /** Sales in the period, every position. */
  sales: number
  /**
   * Positions that could have realized something in the period but have no figures: payouts
   * still loading (`pending`), failed (`unavailable`), or trades that do not add up
   * (`mismatched`). The sums leave them out.
   */
  pending: number
  unavailable: InstrumentId[]
  mismatched: InstrumentId[]
}

/** A year before `date`: a dividend paid in the period can come from shares held that long. */
const yearBefore = (date: string) => `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`

/** Whether a position without figures could have realized something within `range`. */
function couldRealizeIn(row: PositionRow, { from, to }: DateRange) {
  const trades = row.trades.filter(isTrade)
  if (!trades.some((trade) => to === undefined || trade.date <= to)) return false
  if (from === undefined || isOpen(row)) return true
  const since = yearBefore(from)
  return trades.some((trade) => trade.date >= since)
}

/** The day a cash dividend counts on: its pay date, the ex date while that is unknown. */
const countedOn = (receipt: { payDate: string | null; exDate: string }) =>
  receipt.payDate ?? receipt.exDate

export function realizedSummary(rows: readonly PositionRow[], range: DateRange): RealizedSummary {
  const holdings: RealizedHolding[] = []
  let pending = 0
  const unavailable: InstrumentId[] = []
  const mismatched: InstrumentId[] = []
  for (const row of rows) {
    if (row.state !== 'ok') {
      if (couldRealizeIn(row, range)) {
        if (row.state === 'pending') pending++
        else if (row.state === 'unavailable') unavailable.push(row.id)
        else mismatched.push(row.id)
      }
      continue
    }
    const part = realizedInRange(row.ledger, range)
    const dates = [
      ...part.sales.map((sale) => sale.date),
      ...part.adjustments.map((adjustment) => adjustment.date),
      ...part.dividends.map(countedOn),
    ]
    if (dates.length === 0) continue
    holdings.push({ row, range: part, lastOn: dates.toSorted().at(-1)! })
  }
  holdings.sort((a, b) => b.lastOn.localeCompare(a.lastOn) || a.row.code.localeCompare(b.row.code))
  const sum = (of: (part: RealizedInRange) => number) =>
    holdings.reduce((total, holding) => total + of(holding.range), 0)
  const salesGain = sum((part) => part.salesGain)
  const salesBasis = sum((part) => part.salesBasis)
  return {
    holdings,
    realized: sum((part) => part.realized),
    salesGain,
    salesBasis,
    return: salesBasis > 0 ? salesGain / salesBasis : null,
    proceeds: sum((part) => part.proceeds),
    fees: sum((part) => part.fees),
    taxes: sum((part) => part.taxes),
    dividendIncome: sum((part) => part.dividendIncome),
    sales: sum((part) => part.sales.length),
    pending,
    unavailable,
    mismatched,
  }
}

/** One line under a position on the 已實現 page: a sale, an adjustment that realized, a dividend. */
export type RealizedEvent =
  | { kind: 'sale'; date: string; sale: RealizedSale; price: number | null }
  | { kind: 'adjust'; date: string; adjustment: AppliedAdjustment }
  | { kind: 'dividend'; date: string; receipt: CashReceipt }

const EVENT_ORDER = { sale: 0, adjust: 1, dividend: 2 } as const

/**
 * A position's part of the period line by line, newest first (on one day: sales, adjustments,
 * dividends). A sale carries its trade's price, the dividend the day it counts on (its pay date).
 */
export function realizedEvents(holding: Pick<RealizedHolding, 'row' | 'range'>): RealizedEvent[] {
  const { row, range } = holding
  const events: RealizedEvent[] = [
    ...range.sales.map((sale): RealizedEvent => {
      const trade = row.trades[sale.index]
      return {
        kind: 'sale',
        date: sale.date,
        sale,
        price: trade && isTrade(trade) ? trade.price : null,
      }
    }),
    ...range.adjustments.map((adjustment): RealizedEvent => ({
      kind: 'adjust',
      date: adjustment.date,
      adjustment,
    })),
    ...range.dividends.map((receipt): RealizedEvent => ({
      kind: 'dividend',
      date: countedOn(receipt),
      receipt,
    })),
  ]
  return events.toSorted(
    (a, b) => b.date.localeCompare(a.date) || EVENT_ORDER[a.kind] - EVENT_ORDER[b.kind],
  )
}

/**
 * The calendar years with something realized (a sale, an adjustment's gain or loss, a dividend's
 * income), newest first, always with `today`'s: the 已實現 page's year choices. Not a year still
 * to come: a dividend paid next January is not realized yet (全部 shows it, as 待發放).
 */
export function realizedYears(rows: readonly PositionRow[], today: string): string[] {
  const thisYear = today.slice(0, 4)
  const years = new Set([thisYear])
  for (const row of rows) {
    if (row.state !== 'ok') continue
    const all = realizedInRange(row.ledger)
    for (const date of [
      ...all.sales.map((sale) => sale.date),
      ...all.adjustments.map((adjustment) => adjustment.date),
      ...all.dividends.map(countedOn),
    ]) {
      if (date.slice(0, 4) <= thisYear) years.add(date.slice(0, 4))
    }
  }
  return [...years].toSorted().toReversed()
}

/** The first day whose trades can leave shares a stock dividend added after the last sale. */
const recentSince = (today: string) => `${Number(today.slice(0, 4)) - 1}-01-01`

/**
 * Whose payouts a page fetches. 庫存 (`all` false): open positions (shares and cost depend on
 * them), and positions traded since the start of last year: trades alone can look flat while a
 * stock dividend left odd shares (sell the whole lots of 1,050 held, 50 stay). 已實現 (`all`):
 * every one, closed long ago or not.
 */
export function payoutsNeeded(
  holdings: readonly Holding[],
  today: string,
  all: boolean,
): InstrumentId[] {
  const since = recentSince(today)
  return holdings
    .filter((holding) => {
      if (all) return true
      const ledger = replayPosition(holding.trades)
      if (ledger.shares > 0 || ledger.oversold !== null) return true
      return holding.trades.some((trade) => isTrade(trade) && trade.date >= since)
    })
    .map((holding) => holding.id)
}

/** `1 張 500 股`, `2 張`, `500 股`. */
export function sharesText(shares: number): string {
  const { lots, odd } = lotsOf(shares)
  if (lots === 0) return `${odd.toLocaleString('en-US')} 股`
  return odd === 0
    ? `${lots.toLocaleString('en-US')} 張`
    : `${lots.toLocaleString('en-US')} 張 ${odd} 股`
}

const moneyFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
/** NT$ to the dollar: `1,234,567`. */
export const formatMoney = (value: number | null | undefined) =>
  value == null ? '—' : moneyFormat.format(Math.round(value) || 0)
/** Signed NT$ to the dollar (U+2212 minus): `+1,234`, `−56`, `0`. */
export const formatSignedMoney = (value: number | null | undefined) =>
  value == null ? '—' : formatSigned(Math.round(value) || 0, 0)

/** `12/15` this year, `2025/12/15` otherwise. */
export function shortDate(date: string, today: string): string {
  const [year, month, day] = date.split('-')
  const md = `${Number(month)}/${Number(day)}`
  return year === today.slice(0, 4) ? md : `${year}/${md}`
}

/** A store message with its `YYYY-MM-DD` dates written as the screens write dates. */
export function readableMessage(message: string, today: string): string {
  return message.replaceAll(/\d{4}-\d{2}-\d{2}/g, (date) => shortDate(date, today))
}

/** The day figure's name: 今日 when the quote is today's, else the session's date. */
export function dayLabel(session: string | null, today: string): string {
  return session === null || session === today ? '今日' : shortDate(session, today)
}

/** Calendar days from `from` to `to` (both `YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** The next valid price above or below `price` (a valid one), across a change of tick size. */
function stepTick(id: InstrumentId, price: number, direction: 'up' | 'down'): number {
  if (direction === 'up') return roundToTick(id, price + tickSize(id, price), 'up')
  // Just under 1,000 the tick is 1, not the 5 from 1,000 up.
  return roundToTick(id, price - tickSize(id, price - 1e-6), 'down')
}

/**
 * The price, on the exchange's ticks, at which the position's return (net of the estimated
 * selling costs, as everywhere) reaches `target` (`0` is the break-even, `−0.1` a 10 % loss):
 *
 * - `'up'` (break-even, take-profit, where the return must be at least `target`): the lowest tick
 *   whose return is `≥ target`.
 * - `'down'` (stop-loss, where it must be at most `target`): the highest tick whose return is
 *   `≤ target`.
 *
 * Searched on the real fee and tax functions, whose floors make the curve a staircase; the result
 * is checked at its tick and moved a tick on if a floor put it on the wrong side. `null` when flat.
 */
export function priceForReturn(
  id: InstrumentId,
  ledger: Pick<PositionLedger, 'shares' | 'cost'>,
  target: number,
  settings: HoldingsSettings,
  today: string,
  direction: 'up' | 'down',
): number | null {
  if (ledger.shares <= 0 || ledger.cost <= 0) return null
  const returnAt = (price: number) =>
    valuePosition(id, ledger, [], { price, prevClose: price }, today, settings.fees).return ?? 0
  let low = 0
  let high = (ledger.cost / ledger.shares) * Math.max(2, 2 * (1 + target))
  while (returnAt(high) < target) high *= 2
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2
    if (returnAt(mid) >= target) high = mid
    else low = mid
  }
  if (direction === 'up') {
    let price = roundToTick(id, high, 'up')
    for (let i = 0; i < 20 && returnAt(price) < target; i++) price = stepTick(id, price, 'up')
    return price
  }
  let price = roundToTick(id, low, 'down')
  for (let i = 0; i < 20 && price > 0 && returnAt(price) > target; i++) {
    price = stepTick(id, price, 'down')
  }
  return price > 0 ? price : null
}
