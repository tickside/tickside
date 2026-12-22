// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'

import Tooltip from './Tooltip'
import TooltipHost from './TooltipHost.vue'

const panel = () => document.querySelector('[data-tooltip-panel]')?.textContent?.trim() ?? null

const flagHint = ref<string | undefined>('注意股')
const shown = ref(true)
const price = ref(10)
const Page = defineComponent({
  components: { Tooltip, TooltipHost },
  setup: () => ({ flagHint, shown, price }),
  template: `
    <main>
      <Tooltip text="設定"><button id="icon" aria-label="設定"></button></Tooltip>
      <Tooltip text="貼上一串代號"><button id="worded">貼上</button></Tooltip>
      <Tooltip v-if="shown" :text="'成本 ' + price">
        <!-- a comment is not the element -->
        <div id="row">列<Tooltip :text="flagHint"><i id="flag">注意</i></Tooltip></div>
      </Tooltip>
      <Tooltip text="台積電"><b id="name"><i>台積電</i></b></Tooltip>
      <p id="plain">字</p>
      <TooltipHost />
    </main>`,
})

let wrapper: ReturnType<typeof mount>
const at = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!
const over = (id: string) =>
  at(id).dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms)
  await nextTick()
}

beforeEach(() => {
  vi.useFakeTimers()
  // happy-dom lays nothing out: an element without boxes counts as hidden.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(
    Object.assign([new DOMRect()], { item: () => null }),
  )
  flagHint.value = '注意股'
  shown.value = true
  price.value = 10
  wrapper = mount(Page, { attachTo: document.body })
})
afterEach(() => {
  wrapper.unmount()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Tooltip', () => {
  it('adds no element, and describes rather than names', () => {
    expect(at('row').parentElement?.tagName).toBe('MAIN')
    expect(at('worded').getAttribute('aria-description')).toBe('貼上一串代號')
    // The same words are the name already.
    expect(at('icon').getAttribute('aria-description')).toBeNull()
    expect(at('name').getAttribute('aria-description')).toBeNull()
    expect(document.querySelector('[title]')).toBeNull()
  })

  it('opens where the pointer rests, not where it passes', async () => {
    over('icon')
    await wait(300)
    over('plain')
    await wait(1000)
    expect(panel()).toBeNull()
    over('worded')
    await wait(499)
    expect(panel()).toBeNull()
    await wait(1)
    expect(panel()).toBe('貼上一串代號')
    over('plain')
    await nextTick()
    expect(panel()).toBeNull()
  })

  it('shows the innermost hint, and the outer one where the inner has none', async () => {
    over('flag')
    await wait(500)
    expect(panel()).toBe('注意股')
    over('row')
    await wait(500)
    expect(panel()).toBe('成本 10')
    flagHint.value = undefined
    over('plain')
    await wait(1000)
    over('flag')
    await wait(500)
    expect(panel()).toBe('成本 10')
  })

  it('follows its text while open, and goes when its element does', async () => {
    over('row')
    await wait(500)
    price.value = 11
    await wait(200)
    expect(panel()).toBe('成本 11')
    shown.value = false
    await wait(200)
    expect(panel()).toBeNull()
  })

  it('stays closed after a press until the pointer has left', async () => {
    at('worded').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    over('worded')
    await wait(1000)
    expect(panel()).toBeNull()
    over('plain')
    over('worded')
    await wait(500)
    expect(panel()).toBe('貼上一串代號')
  })

  it('closes on a key without taking it', async () => {
    over('worded')
    await wait(500)
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(escape)
    await nextTick()
    expect(panel()).toBeNull()
    expect(escape.defaultPrevented).toBe(false)
  })

  it('repeats a name only while it is cut off', async () => {
    over('name')
    await wait(500)
    expect(panel()).toBeNull()
    vi.spyOn(at('name'), 'scrollWidth', 'get').mockReturnValue(80)
    over('plain')
    over('name')
    await wait(500)
    expect(panel()).toBe('台積電')
  })

  it('gives back what a narrow panel hides, though the markup has it', async () => {
    vi.spyOn(at('name'), 'innerText', 'get').mockReturnValue('台積')
    over('name')
    await wait(500)
    expect(panel()).toBe('台積電')
  })
})
