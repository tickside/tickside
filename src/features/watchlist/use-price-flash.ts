import { onScopeDispose, ref, watch, type Ref } from 'vue'

export type Flash = 'up' | 'down' | null

const FLASH_MS = 800

/**
 * Briefly marks a price change so the eye catches it. Returns the direction of the latest change
 * and a counter that changes on every flash (use it as a `:key` to restart the CSS animation).
 * The first value after mount never flashes.
 */
export function usePriceFlash(price: () => number | null | undefined): {
  flash: Ref<Flash>
  tick: Ref<number>
} {
  const flash = ref<Flash>(null)
  const tick = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(price, (next, previous) => {
    if (next == null || previous == null || next === previous) return
    flash.value = next > previous ? 'up' : 'down'
    tick.value++
    clearTimeout(timer)
    timer = setTimeout(() => (flash.value = null), FLASH_MS)
  })
  onScopeDispose(() => clearTimeout(timer))

  return { flash, tick }
}
