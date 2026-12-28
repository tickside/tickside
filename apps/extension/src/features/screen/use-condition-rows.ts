import { shallowRef, watch, type WritableComputedRef } from 'vue'

import {
  addRow,
  candlesWithin,
  change,
  conditionsOf,
  emptyRows,
  pick,
  place,
  type ConditionRow,
} from './condition-rows'
import { isSame, type ScreenCondition } from './screen-conditions'

/**
 * The rows of 條件頁 over the conditions kept: what is typed into a row stays in that row, though
 * the condition kept has no place of its own. Conditions changed by anything else are placed anew.
 */
export function useConditionRows(conditions: WritableComputedRef<readonly ScreenCondition[]>) {
  const rows = shallowRef<ConditionRow[]>(place(emptyRows(), conditions.value))
  function apply(next: ConditionRow[]) {
    rows.value = next
    conditions.value = conditionsOf(next)
  }
  watch(conditions, (now) => {
    const own = conditionsOf(rows.value)
    const known = (one: ScreenCondition) =>
      own.some((mine) => isSame(mine, one) && JSON.stringify(mine) === JSON.stringify(one))
    if (own.length !== now.length || !now.every(known)) rows.value = place(emptyRows(), now)
  })
  return {
    rows,
    pick: (key: string, side = 0) => apply(pick(rows.value, key, side)),
    change: (key: string, condition: ScreenCondition) => apply(change(rows.value, key, condition)),
    candlesWithin: (within: number) => apply(candlesWithin(rows.value, within)),
    add: (key: string) => (rows.value = addRow(rows.value, key)),
    /** Those let go before, beside what has been picked since: also after this page is left. */
    putBack(before: readonly ScreenCondition[]) {
      const now = conditions.value
      const gone = before.filter((one) => !now.some((own) => isSame(own, one)))
      apply(place(rows.value, [...now, ...gone]))
    },
    /** Lets go of all; the numbers typed stay in their rows. */
    clear: () => apply(rows.value.map((row) => ({ ...row, picked: null }))),
  }
}
