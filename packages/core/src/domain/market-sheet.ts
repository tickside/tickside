import type { ListingVenue } from './market-day'

/**
 * The daily reports of a whole exchange by stock that a market is screened by besides prices
 * (ADR 0027). A new one is an entry here, in `services/market-sheets.ts`, and in
 * `compute/stock-features/sheets.ts`, which says what a stock left out of it means.
 *
 * - `institutional`: net buying in shares of `foreign` (外資 without 外資自營商), `trust` and all
 *   three groups together (`total`). Only the stocks they traded.
 * - `ownership`: what `foreign` investors hold of the shares issued, a ratio.
 * - `margin`: lots bought on margin (`balance`) and sold short (`short`) that are still open, how
 *   many may be of each (`limit`, `shortLimit`; 0 while none may be added), 1 for `marginable` and
 *   `shortable` when it may be bought or sold so the next day, and the day's `offset` (資券互抵). Only the stocks that have
 *   margin trading.
 * - `dayTrades`: `shares` bought and sold within the day (現股當沖). Only the stocks that may be.
 */
export const SHEET_IDS = ['institutional', 'ownership', 'margin', 'dayTrades'] as const
export type SheetId = (typeof SHEET_IDS)[number]

/** One day of one of them, as columns in the order of `codes`, as `MarketDay` has them. */
export interface MarketSheet {
  sheet: SheetId
  venue: ListingVenue
  /** `YYYY-MM-DD`. */
  date: string
  codes: string[]
  columns: Readonly<Record<string, Float64Array>>
}

/** Where the sheets are kept; each app brings its own, core keeps none. */
export interface MarketSheetStore {
  /** The dates saved, and when the exchange gave each (epoch ms). */
  dates(sheet: SheetId, venue: ListingVenue): Promise<ReadonlyMap<string, number>>
  /** The saved sheets from `from` through `to`, oldest first. */
  sheets(sheet: SheetId, venue: ListingVenue, from: string, to: string): Promise<MarketSheet[]>
  /** Replaces what was saved for the day. */
  save(sheet: MarketSheet, at: number): Promise<void>
}
