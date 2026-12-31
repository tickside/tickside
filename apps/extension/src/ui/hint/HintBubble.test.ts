// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'

import HintBubble from './HintBubble.vue'

/** A target on the page, with a box (happy-dom lays nothing out). */
function addTarget(anchor: string) {
  const target = document.createElement('button')
  target.dataset.onboarding = anchor
  target.getBoundingClientRect = () => new DOMRect(100, 100, 40, 24)
  document.body.append(target)
  return target
}

function mountBubble(anchor = 'here') {
  return mount(HintBubble, {
    props: { anchor },
    slots: { default: () => h('p', '提示') },
    attachTo: document.body,
  })
}

/** Placed on an animation frame; the fake timers drive it. */
const settle = async () => {
  await vi.advanceTimersByTimeAsync(300)
}

const esc = (target: EventTarget = document.body) => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('HintBubble', () => {
  it('closes on an Esc nobody else took, and keeps it from going further', async () => {
    addTarget('here')
    const wrapper = mountBubble()
    await settle()
    const event = esc()
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
    // The page's own Esc (back) and Chrome's (close the popup) skip a handled Esc.
    expect(event.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('leaves Esc to an open menu or list, and to a text field', async () => {
    addTarget('here')
    const wrapper = mountBubble()
    await settle()

    const layer = document.createElement('div')
    layer.setAttribute('data-dismissable-layer', '')
    document.body.append(layer)
    esc()
    layer.remove()

    const field = document.createElement('input')
    document.body.append(field)
    esc(field)

    expect(wrapper.emitted('dismiss')).toBeUndefined()
    wrapper.unmount()
  })

  it('closes on an Esc on a checkbox just ticked, and keeps it from the page', async () => {
    addTarget('here')
    const wrapper = mountBubble()
    await settle()
    const box = document.createElement('input')
    box.type = 'checkbox'
    document.body.append(box)
    const event = esc(box)
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
    expect(event.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('reports a target that never shows up, or that goes away, once', async () => {
    const wrapper = mountBubble('nowhere')
    await vi.advanceTimersByTimeAsync(2500)
    expect(wrapper.emitted('missing')).toHaveLength(1)
    wrapper.unmount()

    // Shown at first, then gone (the user emptied the pinned strip).
    const target = addTarget('strip')
    const shown = mountBubble('strip')
    await settle()
    expect(shown.emitted('missing')).toBeUndefined()
    target.remove()
    await vi.advanceTimersByTimeAsync(2500)
    expect(shown.emitted('missing')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2500)
    expect(shown.emitted('missing')).toHaveLength(1)
    shown.unmount()
  })

  it('ignores Esc while its target is off the page', async () => {
    const wrapper = mountBubble('nowhere')
    await settle()
    esc()
    expect(wrapper.emitted('dismiss')).toBeUndefined()
    wrapper.unmount()
  })
})
