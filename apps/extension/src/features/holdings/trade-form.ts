import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionRecord, PositionTrade } from '@tickside/core/domain/position'
import {
  BOARD_LOT,
  commission,
  sellCommission,
  transactionTax,
  transactionTaxRate,
  type FeeSchedule,
} from '@tickside/core/domain/tw-trading-costs'

/**
 * The trade form's rules (ADR 0020): what the fee and tax start at, when a sell starts as a day
 * trade, how 張 and 股 make a share count, and what the form saves. The defaults are only that:
 * the stored amounts are what the user leaves in the fields, so a later change of rule never
 * rewrites a recorded trade.
 */

/** 買進, 賣出, or 期初部位 (an opening buy: shares and cost per share, fees already in it). */
export type TradeKind = 'buy' | 'sell' | 'opening'

/** A trade's kind, or 分割／減資 (`adjust`, ADR 0020「分割與減資」): what the form and the list show. */
export type RecordKind = TradeKind | 'adjust'

export const kindOf = (record: PositionRecord): RecordKind =>
  record.side === 'adjust' ? 'adjust' : record.opening ? 'opening' : record.side

/** A whole, non-negative count from a field; empty is 0, anything else `null`. */
function countFrom(text: string): number | null {
  const trimmed = text.trim().replaceAll(',', '')
  if (trimmed === '') return 0
  const value = Number(trimmed)
  return Number.isInteger(value) && value >= 0 ? value : null
}

/**
 * Shares from the 張 and 股 fields. Empty fields count as 0; anything else that is not a whole,
 * non-negative number makes the count unknown (`null`).
 */
export function sharesFrom(lots: string, odd: string): number | null {
  const l = countFrom(lots)
  const o = countFrom(odd)
  if (l === null || o === null) return null
  return l * BOARD_LOT + o
}

/**
 * The default commission: none on an opening position (its cost has it). A sell is estimated as
 * core values one (a board-lot order and an odd-lot order, each with its minimum), so the fee the
 * form starts at is the one the unrealized figure assumed. A buy is one order at its own minimum.
 */
export function defaultFee(kind: TradeKind, shares: number, price: number, fees: FeeSchedule) {
  if (kind === 'opening') return 0
  if (kind === 'sell') return sellCommission(shares, price, fees)
  return commission(shares * price, shares, fees)
}

/** The default transaction tax: sells only, by the rule of the trade's date. */
export function defaultTax(
  id: InstrumentId,
  kind: TradeKind,
  shares: number,
  price: number,
  date: string,
  dayTrade: boolean,
) {
  if (kind !== 'sell') return 0
  return transactionTax(id, shares * price, date, { dayTrade })
}

/** `0.3%`, `0.15%`, `免徵`: the rate the default tax took. */
export function taxRateLabel(id: InstrumentId, date: string, dayTrade: boolean): string {
  const rate = transactionTaxRate(id, date, { dayTrade })
  return rate === 0 ? '免徵' : `${Number((rate * 100).toFixed(4))}%`
}

/**
 * Whether a sell of `shares` on `date` starts as a day trade: when the day's buys (not an opening
 * position, which was held before) still cover it after the day's earlier sells. `except` is the
 * trade being edited; it keeps its place, and a new sell goes after the day's other trades (same-day
 * trades replay in their recorded order). Only a default: a sell that is partly a day trade is the
 * user's to mark.
 */
export function defaultDayTrade(
  trades: readonly PositionRecord[],
  date: string,
  shares: number,
  except?: number,
): boolean {
  const place = except ?? trades.length
  let bought = 0
  let sold = 0
  trades.forEach((trade, index) => {
    // A split that day took effect before the day's trades: they are all in new shares.
    if (index === except || trade.date !== date || trade.side === 'adjust') return
    if (trade.side === 'buy' && !trade.opening) bought += trade.shares
    else if (trade.side === 'sell' && index < place) sold += trade.shares
  })
  const left = bought - sold
  return left > 0 && shares <= left
}

/** `2.8` for a 0.28 discount, `''` for none (the field's placeholder says 不打折). */
export const discountText = (discount: number) =>
  discount >= 1 ? '' : String(Number((discount * 10).toFixed(4)))

/** The discount a 折 field means: `2.8` → 0.28, empty → 1 (none); `null` when not one. */
export function discountFrom(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return 1
  const value = Number(trimmed)
  if (!Number.isFinite(value) || value <= 0 || value > 10) return null
  // 2.8 / 10 is 0.27999…: the stored discount is the one typed.
  return Number((value / 10).toFixed(6))
}

/** A money field's amount: a whole or decimal NT$ not below 0; `null` when not one. */
export function amountFrom(text: string): number | null {
  const trimmed = text.trim().replaceAll(',', '')
  if (trimmed === '') return null
  const value = Number(trimmed)
  return Number.isFinite(value) && value >= 0 ? value : null
}

export interface TradeFields {
  kind: TradeKind
  date: string
  shares: number
  price: number
  fee: number
  tax: number
  dayTrade: boolean
  note: string
}

/** The trade the form saves. */
export function tradeOf(fields: TradeFields): PositionTrade {
  const { kind, date, shares, price, note } = fields
  const sell = kind === 'sell'
  return {
    date,
    side: sell ? 'sell' : 'buy',
    shares,
    price,
    fee: kind === 'opening' ? 0 : fields.fee,
    tax: sell ? fields.tax : 0,
    ...(kind === 'opening' ? { opening: true as const } : {}),
    ...(sell && fields.dayTrade ? { dayTrade: true as const } : {}),
    ...(note.trim() ? { note: note.trim() } : {}),
  }
}

/** What the trade costs or brings in: paid on a buy, received on a sell, the cost of an opening. */
export function cashOf(trade: PositionTrade): number {
  const amount = trade.shares * trade.price
  if (trade.opening) return amount
  return trade.side === 'buy' ? amount + trade.fee : amount - trade.fee - trade.tax
}

/** Two records are the same (the one being edited is still the one stored). */
export const sameTrade = (a: PositionRecord | undefined, b: PositionRecord | undefined) =>
  a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b)
