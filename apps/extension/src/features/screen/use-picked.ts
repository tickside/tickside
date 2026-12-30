import { computed, onBeforeUnmount, shallowRef, type Ref } from 'vue'

import { usePageState } from '@/ui/page/page-memory'
import { toast } from '@/ui/toast/toast'

import { isTyped, placeOf, putBack, withoutRepeats } from './condition-list'
import { conditionText, type ScreenCondition } from './screen-conditions'

const undoable = (text: string, undo: () => void) =>
  toast(text, { action: { label: '復原', run: undo } })

/**
 * The conditions picked as their page changes them: picking, letting go of and having back, and
 * which of them is being adjusted while that goes on around it.
 */
export function usePicked({
  conditions,
  industries,
}: {
  conditions: Ref<readonly ScreenCondition[]>
  industries: Ref<readonly string[]>
}) {
  /** Kept by what it is, as others may have come and gone by the time the page is come back to. */
  const left = usePageState<ScreenCondition | null>('adjusting', null)
  /** By place while the page is there: a number typed can rename a condition, and is not to close it. */
  const at = shallowRef(placeOf(conditions.value, left.value))
  const open = shallowRef(at.value !== null)
  /** Another number each time another one is adjusted, whatever place it is at. */
  const turn = shallowRef(0)
  /** Picked or adjusted last, else the newest. */
  const current = computed(() => {
    const last = conditions.value.length - 1
    return last < 0 ? null : Math.min(at.value ?? last, last)
  })
  const adjusted = computed(() => (open.value ? current.value : null))

  onBeforeUnmount(() => {
    left.value = adjusted.value === null ? null : (conditions.value[adjusted.value] ?? null)
    const once = withoutRepeats(conditions.value)
    if (once.length < conditions.value.length) conditions.value = once
  })

  function show(i: number) {
    if (at.value !== i || !open.value) turn.value += 1
    at.value = i
    open.value = true
  }
  const close = () => void (open.value = false)
  /** Pressed on its name: opens it, or closes it again. */
  const toggle = (i: number) => (adjusted.value === i ? close() : show(i))
  const change = (i: number, condition: ScreenCondition) =>
    void (conditions.value = conditions.value.with(i, condition))

  /** What is adjusted changes to it where anything is, and nothing opens by itself. */
  function pick(condition: ScreenCondition) {
    conditions.value = [...conditions.value, condition]
    at.value = conditions.value.length - 1
    turn.value += 1
  }

  /** What was adjusted is again (`was`), but not in place of another opened since. */
  function restore(
    removed: readonly ScreenCondition[],
    place: Parameters<typeof putBack>[2],
    was: ScreenCondition | null,
  ) {
    const own = at.value === null ? null : (conditions.value[at.value] ?? null)
    conditions.value = putBack(conditions.value, removed, place)
    if (was && !open.value) show(placeOf(conditions.value, was) ?? 0)
    else at.value = placeOf(conditions.value, own)
  }

  function drop(i: number) {
    const one = conditions.value[i]!
    const wasAdjusted = adjusted.value === i
    conditions.value = conditions.value.toSpliced(i, 1)
    const stayed = conditions.value
    if (wasAdjusted) open.value = false
    if (at.value === i) at.value = null
    else if (at.value !== null && at.value > i) at.value -= 1
    return () => restore([one], { stayed, at: i }, wasAdjusted ? one : null)
  }
  function remove(i: number) {
    const { name } = conditionText(conditions.value[i]!)
    undoable(`已拿掉「${name}」`, drop(i))
  }
  /** Pressed again where it was picked: only what a third press would not bring back is told. */
  function unpick(own: ScreenCondition) {
    const i = conditions.value.indexOf(own)
    if (i < 0) return
    if (isTyped(own)) remove(i)
    else drop(i)
  }
  function clear() {
    const [before, fields] = [conditions.value, industries.value]
    const own = adjusted.value === null ? null : (before[adjusted.value] ?? null)
    conditions.value = []
    industries.value = []
    at.value = null
    open.value = false
    undoable('已拿掉全部條件', () => {
      restore(before, {}, own)
      industries.value = [...new Set([...fields, ...industries.value])]
    })
  }
  function clearIndustries() {
    const fields = industries.value
    industries.value = []
    undoable('已改回全部產業', () => {
      industries.value = [...new Set([...fields, ...industries.value])]
    })
  }
  return {
    current,
    adjusted,
    turn,
    toggle,
    show,
    close,
    change,
    pick,
    remove,
    unpick,
    clear,
    clearIndustries,
  }
}
