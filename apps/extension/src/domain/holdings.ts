import type { InstrumentId } from '@tickside/core/domain/instrument'
import type {
  CashDividendMode,
  PositionAdjustment,
  PositionRecord,
  PositionTrade,
} from '@tickside/core/domain/position'
import { DEFAULT_FEES, taxKind, type FeeSchedule } from '@tickside/core/domain/tw-trading-costs'

/**
 * Holdings (ADR 0020): each position is its trades, one `chrome.storage.sync` item per
 * instrument. Types, limits and the checks of a single trade; the changes that replay a history
 * are in `compute/holdings.ts`. A change that breaks a rule throws `HoldingsError` with a message
 * for the user and changes nothing.
 */

export interface Holding {
  id: InstrumentId
  /**
   * Trades and adjustments (splits, capital reductions), by date; same-day records in the order
   * they were entered. Named `trades` as stored (`holding.<id>`).
   */
  trades: readonly PositionRecord[]
}

export interface HoldingsSettings {
  fees: FeeSchedule
  cashDividends: CashDividendMode
}

export interface HoldingsState {
  settings: HoldingsSettings
  /** In no particular order (screens sort them). */
  holdings: readonly Holding[]
  /**
   * Instruments whose stored item this version cannot read (written by a newer one, e.g. with a
   * kind of record it does not know). They are not shown, and changing them is refused: a new
   * trade would be written over the whole stored history.
   */
  unreadable?: readonly InstrumentId[]
}

export const DEFAULT_HOLDINGS_SETTINGS: HoldingsSettings = {
  fees: DEFAULT_FEES,
  cashDividends: 'income',
}

/**
 * Below `chrome.storage.sync`'s 8 KB per item, leaving room for the key and rounding.
 * [Assumption] Chrome counts the key plus the JSON of the value; measured here in UTF-8 bytes,
 * which is never less than that.
 */
export const MAX_HOLDING_BYTES = 7_680
/** All holdings together, leaving the other half of the 100 KB to watchlists, alerts, settings. */
export const MAX_HOLDINGS_BYTES = 50 * 1024
/** Also keeps clear of sync's 512 items. */
export const MAX_HOLDINGS = 200
export const MAX_NOTE_LENGTH = 40
export const MAX_SHARES = 1_000_000_000

export class HoldingsError extends Error {
  override readonly name = 'HoldingsError'
}

/** The stored form of a holding, shared with the storage module so sizes match what is written. */
export const holdingKey = (id: InstrumentId) => `holding.${id}`
export const holdingRecord = (holding: Holding) => ({ v: 1, trades: holding.trades })

const encoder = new TextEncoder()
/** The bytes a holding takes in sync: key plus value. */
export function holdingBytes(holding: Holding): number {
  return (
    encoder.encode(holdingKey(holding.id)).length +
    encoder.encode(JSON.stringify(holdingRecord(holding))).length
  )
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
function isDate(value: string) {
  if (!DATE.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  // 2026-13-01 is no date at all; 2026-02-30 is one, but another (March 2).
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/**
 * Taiwan stocks and ETFs only (ADR 0020「範圍」): the securities whose tax rules are known
 * (`taxKind`). ETNs, REITs, TDRs and warrants are not recorded yet.
 */
export const canHold = (id: InstrumentId) => taxKind(id) !== null

function checkNote(note: string | undefined): string | undefined {
  const trimmed = note?.trim()
  if (trimmed && trimmed.length > MAX_NOTE_LENGTH) {
    throw new HoldingsError(`備註最多 ${MAX_NOTE_LENGTH} 字`)
  }
  return trimmed || undefined
}

function checkDate(date: string, today: string) {
  if (!isDate(date)) throw new HoldingsError('日期格式不對')
  if (date > today) throw new HoldingsError('日期不能晚於今天')
}

/** Largest split ratio accepted (new shares per old share); anything larger is a typo. */
export const MAX_SPLIT_RATIO = 1000
/** Largest cash per old share a capital reduction can return, NT$. */
export const MAX_RETURNED_PER_SHARE = 10_000

/** Checks a split or capital reduction on its own (ADR 0020「分割與減資」). Returns it tidied. */
function checkAdjustment(record: PositionAdjustment, today: string): PositionAdjustment {
  checkDate(record.date, today)
  const { ratio, cashPerShare = 0 } = record
  if (!Number.isFinite(ratio) || ratio <= 0) throw new HoldingsError('股數比例要大於 0')
  if (ratio > MAX_SPLIT_RATIO) throw new HoldingsError('股數比例太大')
  if (!Number.isFinite(cashPerShare) || cashPerShare < 0) {
    throw new HoldingsError('退還的現金不能是負數')
  }
  if (cashPerShare > MAX_RETURNED_PER_SHARE) throw new HoldingsError('退還的現金太大')
  if (ratio === 1 && cashPerShare === 0) throw new HoldingsError('股數與現金都沒有變動')
  const note = checkNote(record.note)
  return {
    date: record.date,
    side: 'adjust',
    ratio,
    ...(cashPerShare > 0 ? { cashPerShare } : {}),
    ...(note ? { note } : {}),
  }
}

/** Checks one trade or adjustment on its own; `today` is `YYYY-MM-DD`, Taipei. Returns it tidied. */
export function checkTrade(trade: PositionTrade, today: string): PositionTrade
export function checkTrade(record: PositionRecord, today: string): PositionRecord
export function checkTrade(record: PositionRecord, today: string): PositionRecord {
  if (record.side === 'adjust') return checkAdjustment(record, today)
  const trade = record
  checkDate(trade.date, today)
  if (!Number.isInteger(trade.shares) || trade.shares <= 0) {
    throw new HoldingsError('股數要是正整數')
  }
  if (trade.shares > MAX_SHARES) throw new HoldingsError('股數太大')
  if (!Number.isFinite(trade.price) || trade.price <= 0) throw new HoldingsError('價格要大於 0')
  if (!Number.isFinite(trade.fee) || trade.fee < 0) throw new HoldingsError('手續費不能是負數')
  if (!Number.isFinite(trade.tax) || trade.tax < 0) throw new HoldingsError('證交稅不能是負數')
  if (trade.side === 'buy' && trade.tax !== 0) throw new HoldingsError('買進沒有證交稅')
  if (trade.opening && trade.side !== 'buy') throw new HoldingsError('期初部位只能是買進')
  if (trade.dayTrade && trade.side !== 'sell') throw new HoldingsError('當沖只標在賣出')
  const note = checkNote(trade.note)
  const { note: _, opening, dayTrade, ...rest } = trade
  return {
    ...rest,
    ...(opening ? { opening } : {}),
    ...(dayTrade ? { dayTrade } : {}),
    ...(note ? { note } : {}),
  }
}

export function setHoldingsSettings(
  state: HoldingsState,
  settings: HoldingsSettings,
): HoldingsState {
  const { discount, minFee, minFeeOddLot } = settings.fees
  if (!(discount > 0 && discount <= 1)) throw new HoldingsError('手續費折數要在 0 到 1 之間')
  if (!(minFee >= 0) || !(minFeeOddLot >= 0)) throw new HoldingsError('最低手續費不能是負數')
  return { ...state, settings }
}
