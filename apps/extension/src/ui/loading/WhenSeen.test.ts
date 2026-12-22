// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import WhenSeen from './WhenSeen.vue'

afterEach(() => vi.unstubAllGlobals())

describe('WhenSeen', () => {
  it('mounts its content only once its mark is on screen, and keeps it after', async () => {
    let report!: (entries: { isIntersecting: boolean }[]) => void
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof report) {
          report = callback
        }
        observe() {}
        disconnect() {}
      },
    )
    const mounted = vi.fn<() => void>()
    const Content = defineComponent({
      setup() {
        mounted()
        return () => h('p', 'content')
      },
    })
    const wrapper = mount(WhenSeen, {
      slots: {
        default: Content,
        placeholder: '<h2>title</h2>',
      },
    })
    await nextTick()
    report([{ isIntersecting: false }])
    await nextTick()
    expect(wrapper.text()).toBe('title')
    expect(mounted).not.toHaveBeenCalled()

    report([{ isIntersecting: true }])
    await nextTick()
    report([{ isIntersecting: false }])
    await nextTick()
    expect(wrapper.text()).toBe('content')
    expect(mounted).toHaveBeenCalledTimes(1)
  })
})
