import {
  holderConcentration,
  summarizeInstitutional,
  summarizeMargin,
  type HolderConcentration,
  type InstitutionalSummary,
  type MarginSummary,
} from '../compute/chips'
import { fetchTdccDistribution } from '../data/sources/tdcc/distribution'
import {
  CHIP_HISTORY_MAX_DAYS,
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '../data/sources/yahoo/chips'
import type {
  ShareholderDistribution,
  StockInstitutionalDay,
  StockMarginDay,
} from '../domain/chips'
import { parseInstrumentId, type InstrumentId } from '../domain/instrument'
import { settle, type Part } from './part'

/** Days of history the 20-day sums and changes need: 20 days plus the one they start from. */
const SUMMARY_DAYS = 21

export interface StockChips {
  institutional: Part<{ days: StockInstitutionalDay[]; summary: InstitutionalSummary }>
  margin: Part<{ days: StockMarginDay[]; summary: MarginSummary }>
  /** The latest week's TDCC shareholding distribution. */
  holders: Part<{ distribution: ShareholderDistribution; concentration: HolderConcentration }>
}

/** TDCC's whole-market table by security code; ~2.4 MB, so consumers pass a cached loader. */
export type ShareholderTable = (
  signal?: AbortSignal,
) => Promise<Map<string, ShareholderDistribution>>

export interface StockChipsOptions {
  signal?: AbortSignal
  /** Defaults to downloading the table on every call; pass a cached loader instead (ADR 0013). */
  shareholderTable?: ShareholderTable
}

/**
 * A Taiwan security's positioning: daily institutional trading and margin balances for the last
 * `days` trading days (oldest first), each with a summary of streaks and 5/20-day changes, and the
 * latest weekly shareholding distribution. The three come from separate sources and fail
 * independently.
 */
export async function fetchStockChips(
  id: InstrumentId,
  days: number,
  { signal, shareholderTable = fetchTdccDistribution }: StockChipsOptions = {},
): Promise<StockChips> {
  const fetchDays = Math.min(Math.max(days, SUMMARY_DAYS), CHIP_HISTORY_MAX_DAYS)
  const { code } = parseInstrumentId(id)
  const [institutional, margin, holders] = await Promise.all([
    settle(async () => {
      const history = await fetchYahooInstitutionalHistory(id, fetchDays, signal)
      const summary = summarizeInstitutional(history)
      return summary && { days: history.slice(-days), summary }
    }, `no institutional data for ${id}`),
    settle(async () => {
      const history = await fetchYahooMarginHistory(id, fetchDays, signal)
      const summary = summarizeMargin(history)
      return summary && { days: history.slice(-days), summary }
    }, `no margin data for ${id}`),
    settle(async () => {
      const distribution = (await shareholderTable(signal)).get(code)
      return distribution && { distribution, concentration: holderConcentration(distribution) }
    }, `TDCC lists no distribution for ${code}`),
  ])
  return { institutional, margin, holders }
}
