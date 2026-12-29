import { shallowRef, watch, type WritableComputedRef } from 'vue'

import {
  addRow,
  change,
  conditionsOf,
  emptyRows,
  place,
  toggle,
  type ConditionRow,
} from './condition-rows'
import { isEqual, isSame, type ScreenCondition } from './screen-conditions'

/**
 * The rows of 條件頁 over the conditions kept: one typed into stays in its row, though the condition
 * kept has no place of its own. Conditions changed by anything else are placed anew.
 */
export function useConditionRows(conditions: WritableComputedRef<readonly ScreenCondition[]>) {
  const rows = shallowRef<ConditionRow[]>(place(emptyRows(), conditions.value))
  function apply(next: ConditionRow[]) {
    rows.value = next
    conditions.value = conditionsOf(next)
  }
  watch(conditions, (now) => {
    const own = conditionsOf(rows.value)
    const known = (one: ScreenCondition) => own.some((mine) => isEqual(mine, one))
    if (own.length !== now.length || !now.every(known)) rows.value = place(rows.value, now)
  })
  return {
    rows,
    toggle: (key: string) => apply(toggle(rows.value, key)),
    change: (key: string, condition: ScreenCondition) => apply(change(rows.value, key, condition)),
    add: (feature: string) => apply(addRow(rows.value, feature)),
    /** Each where the catalogue has it, once nobody is typing: 季線 set to 20 days is 月線. */
    settle: () => (rows.value = place(emptyRows(), conditions.value)),
    /**
     * Those let go before with the numbers they had, beside what has been picked since: also after
     * this page is left. One picked again meanwhile has lost its numbers, so it makes way.
     */
    putBack(before: readonly ScreenCondition[]) {
      const since = conditions.value.filter((own) => !before.some((one) => isSame(own, one)))
      apply(place(rows.value, [...since, ...before]))
    },
    clear: () => apply(place(rows.value, [])),
  }
}
