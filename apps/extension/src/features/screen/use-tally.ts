import { isByStock } from '@tickside/core/compute/screening/needs'

import { missingOf } from './company-data'
import { asCondition, conditionText, type ScreenCondition } from './screen-conditions'
import { useConditionCounts } from './use-condition-counts'
import type { useScreening } from './use-screening'

export interface Tally {
  /** Empty while it is not known, 「–」 where it cannot be. */
  count: string
  waiting: boolean
  /** What it asks, and why there is no count. */
  hint: string
  /** Its days are only fetched once it is picked. */
  later: boolean
  /** It is asked of one stock at a time, and only of those that meet the rest. */
  asked?: boolean
}

/** What is told beside each of `shown` of how many stocks meet it by itself. */
export function useTally(
  shown: () => readonly ScreenCondition[],
  { screen, market, online, settled }: ReturnType<typeof useScreening>,
) {
  const countOf = useConditionCounts(
    shown,
    screen.result,
    (condition) => screen.countOf(asCondition(condition)),
    () => market.value,
    screen.awaited,
  )
  return (condition: ScreenCondition, picked: boolean): Tally => {
    const count = countOf(condition)
    const missing = missingOf(condition, screen)
    const { detail: hint } = conditionText(condition)
    const plain = { count: '', waiting: false, hint, later: false }
    if (count !== undefined && count !== null) {
      const stocks = count.toLocaleString('en-US')
      // Said again where it is pointed at: beside a long name there may be no room for it.
      return { ...plain, count: stocks, hint: `${hint}。單獨符合 ${stocks} 檔` }
    }
    // Asked only of the stocks that meet the rest, it has no count of its own.
    if (missing !== 'failed' && isByStock(asCondition(condition))) {
      const how = picked
        ? '只查符合其他條件的股票，沒有單獨的檔數'
        : '選了才查，而且只查符合其他條件的股票'
      return { ...plain, count: '–', hint: `${hint}。${how}`, asked: true }
    }
    if (missing === 'coming' && online.value) return { ...plain, waiting: true }
    if (count === undefined && missing === undefined) return plain
    const absent = count === undefined || missing === 'failed' || missing === 'coming'
    const later = !absent && !picked
    const why = absent
      ? '資料沒有載入'
      : later
        ? '要更多天的資料，選了才會下載'
        : missing === 'offered'
          ? '資料還沒下載'
          : settled.value
            ? '資料不足'
            : '正在補資料'
    return { count: '–', waiting: false, hint: `${hint}。${why}`, later }
  }
}
