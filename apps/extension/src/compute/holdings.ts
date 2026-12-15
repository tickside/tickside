import { replayPosition } from '@tickside/core/compute/positions'
import type { DividendPayout } from '@tickside/core/domain/fundamentals'
import type { InstrumentId } from '@tickside/core/domain/instrument'
import type { PositionRecord } from '@tickside/core/domain/position'

import {
  canHold,
  checkTrade,
  holdingBytes,
  HoldingsError,
  MAX_HOLDING_BYTES,
  MAX_HOLDINGS,
  MAX_HOLDINGS_BYTES,
  type Holding,
  type HoldingsState,
} from '@/domain/holdings'

/**
 * Changes to holdings that need the history replayed (ADR 0020): every one checks that no sell
 * is of more than was held and that the sizes stay within sync's limits, and throws
 * `HoldingsError` otherwise, changing nothing.
 */

/**
 * Inserts by date: a trade after the records already on its date; an adjustment after that date's
 * adjustments but before its trades, the order replay applies them in (so the list reads as it
 * counts: a sell recorded on a split day is in new shares).
 */
function insertByDate(trades: readonly PositionRecord[], trade: PositionRecord): PositionRecord[] {
  const at = trades.findIndex(
    (existing) =>
      existing.date > trade.date ||
      (trade.side === 'adjust' && existing.date === trade.date && existing.side !== 'adjust'),
  )
  return at < 0 ? [...trades, trade] : [...trades.slice(0, at), trade, ...trades.slice(at)]
}

function formatShares(shares: number) {
  return shares.toLocaleString('en-US')
}

/**
 * Puts `trades` in place of `id`'s, after checking the history still holds: no sell of more than
 * was held (stock dividends included, as of `context.today`), and the sizes stay within sync's
 * limits. Without a context (an undo) the history is taken as it was. An empty list removes the
 * holding.
 */
function withTrades(
  state: HoldingsState,
  id: InstrumentId,
  trades: PositionRecord[],
  context: TradeContext | null,
): HoldingsState {
  if (state.unreadable?.includes(id)) {
    throw new HoldingsError('這檔的紀錄來自較新版本的 tickside，請先更新再修改')
  }
  const oversold = context
    ? replayPosition(trades, { payouts: context.payouts, today: context.today }).oversold
    : null
  if (oversold) {
    throw new HoldingsError(
      `${oversold.date} 賣出 ${formatShares(oversold.selling)} 股，但當時只持有 ${formatShares(oversold.held)} 股`,
    )
  }
  const others = state.holdings.filter((holding) => holding.id !== id)
  if (trades.length === 0) return { ...state, holdings: others }
  const holding: Holding = { id, trades }
  if (holdingBytes(holding) > MAX_HOLDING_BYTES) {
    throw new HoldingsError('這檔的交易紀錄已滿，無法再加入')
  }
  const exists = others.length < state.holdings.length
  if (!exists && others.length >= MAX_HOLDINGS) {
    throw new HoldingsError(`庫存最多 ${MAX_HOLDINGS} 檔（含已結清）`)
  }
  const total = others.reduce((sum, other) => sum + holdingBytes(other), holdingBytes(holding))
  if (total > MAX_HOLDINGS_BYTES) throw new HoldingsError('庫存的同步空間已滿，無法再加入')
  const holdings = exists
    ? state.holdings.map((existing) => (existing.id === id ? holding : existing))
    : [...state.holdings, holding]
  return { ...state, holdings }
}

const tradesOf = (state: HoldingsState, id: InstrumentId) =>
  state.holdings.find((holding) => holding.id === id)?.trades ?? []

export interface TradeContext {
  /** `YYYY-MM-DD`, Taipei. */
  today: string
  /**
   * The company's payouts, so shares from stock dividends can be sold. Required: a screen that
   * has not got them yet would refuse every change to a history selling such shares. Pass `[]`
   * only when the company is known to have paid none.
   */
  payouts: readonly DividendPayout[]
}

export function addTrade(
  state: HoldingsState,
  id: InstrumentId,
  trade: PositionRecord,
  context: TradeContext,
): HoldingsState {
  if (!canHold(id)) throw new HoldingsError('庫存只記台股的股票與 ETF')
  const trades = insertByDate(tradesOf(state, id), checkTrade(trade, context.today))
  return withTrades(state, id, trades, context)
}

/** Replaces the trade at `index`; a changed date moves it among the other trades. */
export function updateTrade(
  state: HoldingsState,
  id: InstrumentId,
  index: number,
  trade: PositionRecord,
  context: TradeContext,
): HoldingsState {
  const trades = tradesOf(state, id)
  if (index < 0 || index >= trades.length) throw new HoldingsError('找不到這筆交易')
  const checked = checkTrade(trade, context.today)
  const rest = trades.filter((_, i) => i !== index)
  const next =
    checked.date === trades[index]!.date
      ? trades.map((existing, i) => (i === index ? checked : existing))
      : insertByDate(rest, checked)
  return withTrades(state, id, next, context)
}

/** Removes the trade at `index`; removing the last one removes the holding. */
export function removeTrade(
  state: HoldingsState,
  id: InstrumentId,
  index: number,
  context: TradeContext,
): HoldingsState {
  const trades = tradesOf(state, id)
  if (index < 0 || index >= trades.length) throw new HoldingsError('找不到這筆交易')
  return withTrades(
    state,
    id,
    trades.filter((_, i) => i !== index),
    context,
  )
}

export function removeHolding(state: HoldingsState, id: InstrumentId): HoldingsState {
  const holdings = state.holdings.filter((holding) => holding.id !== id)
  return holdings.length === state.holdings.length ? state : { ...state, holdings }
}

/**
 * Puts back a removed holding as it was (undo). Its history held when it was removed (stock
 * dividend shares included), so only the limits are checked again. Refused once the instrument
 * has trades again (recorded since, here or on another device): they would be overwritten.
 */
export function restoreHolding(state: HoldingsState, holding: Holding): HoldingsState {
  if (state.holdings.some((existing) => existing.id === holding.id)) {
    throw new HoldingsError('這檔之後又有新的紀錄，無法復原')
  }
  return withTrades(state, holding.id, [...holding.trades], null)
}
