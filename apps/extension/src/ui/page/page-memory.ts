import { inject, onBeforeUnmount, shallowRef, watch, type InjectionKey, type Ref } from 'vue'

/**
 * What one visit to a page keeps for the way back: pages under the open one are unmounted (ADR
 * 0008), and coming back to one should find it as it was left. It lives as long as the page is in
 * the history (`app/navigation.ts`); opening the same page anew starts without.
 */
export interface PageMemory {
  /** How far down the page was scrolled. */
  scroll: number
  state: Map<string, unknown>
}

/** Provided by the app shell: the memory of the page that is open now. */
export const PAGE_MEMORY: InjectionKey<() => PageMemory> = Symbol('page-memory')

/** The page's own, to be taken during its setup; one that is thrown away outside the app. */
export const usePageMemory = (): PageMemory =>
  inject(PAGE_MEMORY, null)?.() ?? { scroll: 0, state: new Map() }

/** A ref of this page that is as it was left when the page is come back to. */
export function usePageState<T>(name: string, initial: T): Ref<T> {
  // Taken now: it may still change while the next page is already the open one.
  const kept = usePageMemory().state
  // Only this call writes under the name, and in this type.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const state = shallowRef(kept.has(name) ? (kept.get(name) as T) : initial)
  watch(state, (value) => kept.set(name, value), { flush: 'sync' })
  return state
}

/**
 * A form that is as far as it was filled in when its page is come back to. Call it before what
 * fills the form in; `restored` says there is nothing left to fill. `fits` turns down what was
 * kept when it is of something that has changed since. `forget` once it is saved.
 */
export function useKeptForm<T extends Record<string, unknown>>(
  fields: { [K in keyof T]: Ref<T[K]> },
  fits: (kept: T) => boolean = () => true,
) {
  const { state } = usePageMemory()
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written below alone
  const before = state.get('form') as T | undefined
  const restored = before !== undefined && fits(before)
  if (restored) for (const name in fields) fields[name].value = before[name]
  let done = false
  onBeforeUnmount(() => {
    if (done) state.delete('form')
    else
      state.set('form', Object.fromEntries(Object.keys(fields).map((k) => [k, fields[k]!.value])))
  })
  return { restored, forget: () => void (done = true) }
}

/** How long a page may take to have its content again before its place is given up. */
const WAIT_MS = 5000
const OWN_SCROLLING = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const

/**
 * Scrolls `region` to `top` once its content is long enough to: lists come back a moment after
 * their page. Gives way to the user's own scrolling. Returns a function that calls it off, and
 * says whether there was still something to call off.
 */
export function restoreScroll(region: () => HTMLElement | null | undefined, top: () => number) {
  const until = performance.now() + WAIT_MS
  let waiting = true
  const stop = () => {
    const was = waiting
    waiting = false
    cancelAnimationFrame(frame)
    for (const event of OWN_SCROLLING) window.removeEventListener(event, stop, true)
    return was
  }
  const step = () => {
    const [el, to, late] = [region(), top(), performance.now() > until]
    if (el && (late || el.scrollHeight - el.clientHeight >= to)) el.scrollTop = to
    else if (!late) {
      frame = requestAnimationFrame(step)
      return
    }
    stop()
  }
  // Before the next paint: what is there at once does not show its top first.
  let frame = requestAnimationFrame(() => {
    // Not from the start: the key that led back here is still on its way.
    for (const event of OWN_SCROLLING)
      window.addEventListener(event, stop, { passive: true, capture: true })
    step()
  })
  return stop
}
