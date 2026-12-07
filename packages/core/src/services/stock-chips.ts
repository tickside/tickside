import {
  brokerConcentration,
  brokerTotals,
  holderConcentration,
  summarizeInstitutional,
  summarizeMargin,
  type BrokerTotal,
  type HolderConcentration,
  type InstitutionalSummary,
  type MarginSummary,
} from '../compute/chips'
import { fetchTdccDistribution } from '../data/sources/tdcc/distribution'
import {
  BROKER_HISTORY_MAX_DAYS,
  fetchYahooBrokerTrades,
} from '../data/sources/yahoo/broker-trades'
import { fetchYahooCandles } from '../data/sources/yahoo/chart'
import {
  CHIP_HISTORY_MAX_DAYS,
  fetchYahooInstitutionalHistory,
  fetchYahooMarginHistory,
} from '../data/sources/yahoo/chips'
import type {
  ShareholderDistribution,
  StockBrokerDay,
  StockInstitutionalDay,
  StockMarginDay,
} from '../domain/chips'
import { parseInstrumentId, type InstrumentId } from '../domain/instrument'
import { zonedClock } from '../domain/market'
import { settle, type Part } from './part'

/** Days of history the 20-day sums and changes need: 20 days plus the one they start from. */
const SUMMARY_DAYS = 21

export interface StockChips {
  institutional: Part<{ days: StockInstitutionalDay[]; summary: InstitutionalSummary }>
  margin: Part<{ days: StockMarginDay[]; summary: MarginSummary }>
  /** The latest week's TDCC shareholding distribution. */
  holders: Part<{ distribution: ShareholderDistribution; concentration: HolderConcentration }>
  /** Top broker branches (Yahoo 主力進出): up to the last 30 days, at most `days`. */
  brokers: Part<BrokerChips>
}

export interface BrokerChips {
  days: StockBrokerDay[]
  /** Top-branch net ÷ volume over 1, 5 and 20 days (compute/chips.ts `brokerConcentration`). */
  concentration: { day1: number | null; day5: number | null; day20: number | null }
  /** Why the concentration is missing when the daily volumes could not be fetched. */
  volumeError?: string
  /** Days fetched for the branch totals. */
  totalDays: number
  /** Branches over all the days fetched (up to 30), five largest buyers and sellers. */
  topBuyers: BrokerTotal[]
  topSellers: BrokerTotal[]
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
  const [institutional, margin, holders, brokers] = await Promise.all([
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
    settle(async () => {
      // The daily bars only give the concentration its denominator: their failure leaves the
      // branches standing.
      const [history, candles] = await Promise.all([
        fetchYahooBrokerTrades(id, BROKER_HISTORY_MAX_DAYS, signal),
        fetchYahooCandles([id], 'd', signal).then(
          (result) => ({ bars: result[id] ?? [] }),
          (error: unknown) => ({
            bars: [],
            error: error instanceof Error ? error.message : String(error),
          }),
        ),
      ])
      if (history.length === 0) return null
      const volumes = new Map(
        candles.bars.map((bar) => [
          zonedClock(new Date(bar.time * 1000), 'Asia/Taipei').date,
          bar.volume,
        ]),
      )
      const totals = brokerTotals(history)
      return {
        days: history.slice(-Math.min(days, BROKER_HISTORY_MAX_DAYS)),
        ...('error' in candles ? { volumeError: candles.error } : {}),
        totalDays: history.length,
        concentration: {
          day1: brokerConcentration(history, volumes, 1),
          day5: brokerConcentration(history, volumes, 5),
          day20: brokerConcentration(history, volumes, 20),
        },
        topBuyers: totals.filter((t) => t.net > 0).slice(0, 5),
        topSellers: totals
          .filter((t) => t.net < 0)
          .toReversed()
          .slice(0, 5),
      }
    }, `Yahoo lists no broker data for ${id}`),
  ])
  return { institutional, margin, holders, brokers }
}
