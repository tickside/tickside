// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import {
  PAGE_MEMORY,
  restoreScroll,
  useKeptForm,
  usePageState,
  type PageMemory,
} from './page-memory'

const blank = (): PageMemory => ({ scroll: 0, state: new Map() })

/** Runs `setup` in a page whose memory is whatever `open` gives. */
function visit<T>(open: () => PageMemory, setup: () => T) {
  let result!: T
  const Page = defineComponent({
    setup() {
      result = setup()
      return () => h('div')
    },
  })
  const wrapper = mount(Page, { global: { provide: { [PAGE_MEMORY as symbol]: open } } })
  return { result, leave: () => wrapper.unmount() }
}

const form = (memory: PageMemory) =>
  visit(
    () => memory,
    () => {
      const fields = { lots: ref(''), fee: ref<string | null>(null) }
      return { ...fields, ...useKeptForm(fields) }
    },
  )

/** A region 500 px tall whose content is `height`. */
function region(height: number) {
  const el = document.createElement('div')
  const content = { height }
  Object.defineProperties(el, {
    clientHeight: { get: () => 500 },
    scrollHeight: { get: () => content.height },
  })
  return { el, content }
}

describe('usePageState', () => {
  it('is as it was left on the way back, and starts over on a new visit', () => {
    const memory = blank()
    const first = visit(
      () => memory,
      () => usePageState('filter', ''),
    )
    first.result.value = '台'
    first.leave()
    const again = visit(
      () => memory,
      () => usePageState('filter', ''),
    )
    expect(again.result.value).toBe('台')
    expect(visit(blank, () => usePageState('filter', '')).result.value).toBe('')
  })

  it('stays the page’s own when it changes after the next page is the open one', () => {
    const [own, next] = [blank(), blank()]
    let open = own
    const { result } = visit(
      () => open,
      () => usePageState('filter', ''),
    )
    open = next
    result.value = '台'
    expect(own.state.get('filter')).toBe('台')
    expect(next.state.size).toBe(0)
  })
})

describe('useKeptForm', () => {
  it('is as far as it was filled in on the way back', () => {
    const memory = blank()
    const first = form(memory)
    expect(first.result.restored).toBe(false)
    first.result.lots.value = '7'
    first.leave()
    const { result } = form(memory)
    expect(result.restored).toBe(true)
    expect([result.lots.value, result.fee.value]).toEqual(['7', null])
  })

  it('is not brought back when it no longer fits what it is of', () => {
    const memory = blank()
    const first = form(memory)
    first.result.lots.value = '7'
    first.leave()
    const { result } = visit(
      () => memory,
      () => {
        const lots = ref('')
        return { lots, ...useKeptForm({ lots }, (kept) => kept.lots !== '7') }
      },
    )
    expect([result.restored, result.lots.value]).toEqual([false, ''])
  })

  it('is empty once it was saved, also after having been come back to', () => {
    const memory = blank()
    const first = form(memory)
    first.result.lots.value = '7'
    first.leave()
    const second = form(memory)
    second.result.forget()
    second.leave()
    const { result } = form(memory)
    expect(result.restored).toBe(false)
    expect(result.lots.value).toBe('')
  })
})

describe('restoreScroll', () => {
  beforeEach(() =>
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }),
  )
  afterEach(() => vi.useRealTimers())

  it('waits for the content to be long enough', () => {
    const { el, content } = region(600)
    restoreScroll(
      () => el,
      () => 1500,
    )
    vi.advanceTimersByTime(500)
    expect(el.scrollTop).toBe(0)
    content.height = 2600
    vi.advanceTimersByTime(50)
    expect(el.scrollTop).toBe(1500)
    // Once: from here on it is the user's.
    el.scrollTop = 200
    vi.advanceTimersByTime(500)
    expect(el.scrollTop).toBe(200)
  })

  it('gives way to the user, and to being called off', () => {
    for (const interrupt of [
      () => window.dispatchEvent(new Event('wheel')),
      () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' })),
      (stop: () => void) => stop(),
    ]) {
      const { el, content } = region(600)
      const stop = restoreScroll(
        () => el,
        () => 1500,
      )
      vi.advanceTimersByTime(100)
      interrupt(stop)
      content.height = 2600
      vi.advanceTimersByTime(500)
      expect(el.scrollTop).toBe(0)
    }
  })

  it('is not called off by the key that led back', () => {
    const { el } = region(2600)
    window.addEventListener(
      'keydown',
      () =>
        restoreScroll(
          () => el,
          () => 1500,
        ),
      {
        capture: true,
        once: true,
      },
    )
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))
    vi.advanceTimersByTime(100)
    expect(el.scrollTop).toBe(1500)
  })

  it('goes as far as there is when the content stays shorter', () => {
    const { el } = region(900)
    const set = vi.spyOn(el, 'scrollTop', 'set')
    restoreScroll(
      () => el,
      () => 1500,
    )
    vi.advanceTimersByTime(6000)
    expect(set).toHaveBeenCalledExactlyOnceWith(1500)
  })
})
