import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import { usePriceFlash } from './use-price-flash'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup(initial: number | null) {
  const price = ref<number | null>(initial)
  const scope = effectScope()
  const result = scope.run(() => usePriceFlash(() => price.value))!
  return { price, ...result, stop: () => scope.stop() }
}

describe('usePriceFlash', () => {
  it('flashes in the direction of the change, then clears', async () => {
    const { price, flash, tick } = setup(100)
    price.value = 101
    await nextTick()
    expect(flash.value).toBe('up')
    expect(tick.value).toBe(1)
    vi.advanceTimersByTime(800)
    expect(flash.value).toBeNull()
    price.value = 99
    await nextTick()
    expect(flash.value).toBe('down')
    expect(tick.value).toBe(2)
  })

  it('does not flash when the first price arrives or nothing changed', async () => {
    const { price, flash } = setup(null)
    price.value = 100
    await nextTick()
    expect(flash.value).toBeNull()
    price.value = 100
    await nextTick()
    expect(flash.value).toBeNull()
  })
})
