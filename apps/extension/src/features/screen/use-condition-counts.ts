import { onScopeDispose, shallowRef, watch } from 'vue'

import type { Screening } from '@tickside/core/compute/screening/result'

import type { ScreenCondition } from './screen-conditions'

/** Less than a frame: the 指標 of both exchanges take some 160 ms together (2026-12-28). */
const STEP_MS = 8
const keyOf = ({ feature, slots }: ScreenCondition) => JSON.stringify([feature, slots])

/**
 * How many stocks meet each of `shown` by itself: a few at a time, so that a page of them opens and
 * answers at once. Those counted before stay until they are counted anew.
 */
export function useConditionCounts(
  shown: () => readonly ScreenCondition[],
  result: { readonly value: Screening },
  /** `undefined` while the closes are on their way. */
  countOf: (condition: ScreenCondition) => number | null | undefined,
  /** Where it is counted: what was counted elsewhere is of no use meanwhile. */
  where: () => string,
  /** What a count may still wait for: counted again once that has come. */
  awaited: { readonly value: unknown },
) {
  const counts = shallowRef<ReadonlyMap<string, number | null>>(new Map())
  let timer: ReturnType<typeof setTimeout> | undefined
  function count(queue: readonly ScreenCondition[]) {
    const until = performance.now() + STEP_MS
    const next = new Map(counts.value)
    let done = 0
    while (done < queue.length && (done === 0 || performance.now() < until)) {
      const one = queue[done++]!
      const stocks = countOf(one)
      if (stocks !== undefined) next.set(keyOf(one), stocks)
      // It lacked the days, and now they did not come: not to be said to be short of them still.
      else if (next.get(keyOf(one)) === null) next.delete(keyOf(one))
    }
    counts.value = next
    if (done < queue.length) timer = setTimeout(() => count(queue.slice(done)))
  }
  // The result is made anew whenever the closes are.
  watch(
    [() => shown().map(keyOf).join(), () => result.value, () => awaited.value],
    () => {
      clearTimeout(timer)
      count(shown())
    },
    { immediate: true },
  )
  watch(where, () => (counts.value = new Map()), { flush: 'sync' })
  onScopeDispose(() => clearTimeout(timer))
  /** `undefined` until counted, `null` where it cannot be told. */
  return (condition: ScreenCondition) => counts.value.get(keyOf(condition))
}
