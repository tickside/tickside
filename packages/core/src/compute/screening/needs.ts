import { SHEET_IDS, type SheetId } from '../../domain/market-sheet'
import { STOCK_DATASETS, type StockDataset } from '../../domain/stock-rows'
import { DAY_LENGTHS } from '../patterns/patterns'
import { datasetsOf, daysNeeded, type Condition } from '../stock-features/condition'
import type { DatasetId } from '../stock-features/history'

/** What a question to the whole market takes to be answered (ADR 0027「選股」). */

/** 60 分 K、日 K、週 K. */
export const SCREEN_PERIODS = ['60m', 'd', 'w'] as const
export type ScreenPeriod = (typeof SCREEN_PERIODS)[number]

/**
 * Beyond the days a condition takes: a stock that did not trade on some of them needs older ones.
 * With 60 days for a 60-day average, 186 of TPEx's 903 stocks could not be told; ten more leave
 * hardly any (2026-12-24).
 */
const SPARE_DAYS = 10
/** Trading days that patterns of each period reach back: half a year of days, a year of weeks. */
const PATTERN_DAYS: Readonly<Record<ScreenPeriod, number>> = {
  '60m': 60,
  d: Math.max(...DAY_LENGTHS) + SPARE_DAYS,
  w: 340,
}

export const isSheet = (dataset: DatasetId): dataset is SheetId =>
  (SHEET_IDS as readonly DatasetId[]).includes(dataset)

/** The market's daily reports that `conditions` read, and how many trading days of each. */
export function sheetDaysOf(conditions: readonly Condition[]): ReadonlyMap<SheetId, number> {
  const days = new Map<SheetId, number>()
  for (const condition of conditions) {
    for (const sheet of [...datasetsOf(condition)].filter(isSheet)) {
      days.set(sheet, Math.max(days.get(sheet) ?? 0, daysNeeded(condition, sheet)))
    }
  }
  return days
}

/** One week of the holders is known of the whole market, in one table; those before it are not. */
const WEEKS_IN_TABLE = 1

/**
 * Those `condition` reads a stock at a time: it is asked only of the stocks that meet the others
 * (`narrow.ts`).
 */
export const stockDatasetsOf = (condition: Condition): StockDataset[] =>
  STOCK_DATASETS.filter(
    (one) =>
      datasetsOf(condition).has(one) &&
      (one !== 'holders' || daysNeeded(condition, one) > WEEKS_IN_TABLE),
  )
export const isByStock = (condition: Condition) => stockDatasetsOf(condition).length > 0
/** Whether it takes the table of what the large holders have of every stock. */
export const readsHolderTable = (condition: Condition) =>
  datasetsOf(condition).has('holders') && !stockDatasetsOf(condition).includes('holders')

/**
 * Trading days of closes to have for `conditions`, those that only add to it (加分) among them, and
 * for patterns of `period`.
 */
export const screenDaysOf = (period: ScreenPeriod, conditions: readonly Condition[]) =>
  Math.max(
    PATTERN_DAYS[period],
    ...conditions.map((one) => daysNeeded(one) + SPARE_DAYS),
    // Of the reports by stock too, whose days are told by those of the closes: each exchange may be
    // a day ahead of the other, and the newest not out.
    ...[...sheetDaysOf(conditions).values()].map((days) => days + 2),
  )
