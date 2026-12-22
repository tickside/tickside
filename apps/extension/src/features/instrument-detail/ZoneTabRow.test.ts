// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { TabsRoot } from 'reka-ui'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import type { TabDef } from './layout'
import ZoneTabRow from './ZoneTabRow.vue'

const TABS: TabDef[] = [
  { id: 'quote', label: '報價', zone: 'lower', kinds: ['stock'] },
  { id: 'book', label: '五檔', zone: 'lower', kinds: ['stock'] },
]

/** The row inside its zone's TabsRoot, the way the detail page uses it. */
function mountRow() {
  const selected = ref('book')
  const expanded = ref(false)
  const toggles = ref(0)
  const Host = defineComponent(
    () => () =>
      h(
        TabsRoot,
        {
          modelValue: selected.value,
          'onUpdate:modelValue': (v: string | number) => (selected.value = String(v)),
        },
        () =>
          h(ZoneTabRow, {
            zone: 'lower',
            tabs: TABS,
            selected: selected.value,
            expanded: expanded.value,
            onToggle: () => {
              toggles.value++
              expanded.value = !expanded.value
            },
          }),
      ),
  )
  const wrapper = mount(Host, { attachTo: document.body })
  const tab = (label: string) =>
    wrapper.findAll('[role="tab"]').find((t) => t.text().startsWith(label))!
  return { wrapper, tab, selected, expanded, toggles }
}

/** A mouse click as the browser sends it: pointer down (reka selects here), then click. */
async function press(el: ReturnType<ReturnType<typeof mountRow>['tab']>) {
  await el.trigger('pointerdown', { button: 0, pointerType: 'mouse' })
  await el.trigger('mousedown', { button: 0 })
  await el.trigger('click', { button: 0 })
}

describe('ZoneTabRow', () => {
  it('selects another tab without expanding', async () => {
    const { tab, selected, toggles } = mountRow()
    await press(tab('報價'))
    expect(selected.value).toBe('quote')
    expect(toggles.value).toBe(0)
  })

  it('expands, then restores, when the selected tab is clicked again', async () => {
    const { tab, expanded, toggles } = mountRow()
    await press(tab('五檔'))
    expect([toggles.value, expanded.value]).toEqual([1, true])
    await press(tab('五檔'))
    expect([toggles.value, expanded.value]).toEqual([2, false])
  })

  it('toggles with Enter on the selected tab; on another tab Enter only selects it', async () => {
    const { tab, selected, toggles } = mountRow()
    await tab('五檔').trigger('keydown', { key: 'Enter' })
    expect(toggles.value).toBe(1)
    await tab('報價').trigger('keydown', { key: 'Enter' })
    expect([selected.value, toggles.value]).toEqual(['quote', 1])
  })

  it('shows the zoom state on the selected tab itself', async () => {
    const { tab } = mountRow()
    expect(tab('五檔').attributes('data-tooltip')).toContain('再點一次放大')
    expect(tab('報價').attributes('data-tooltip')).toBeUndefined()
    await press(tab('五檔'))
    expect(tab('五檔').attributes('data-tooltip')).toContain('再點一次還原')
    expect(tab('五檔').text()).toContain('已放大')
  })
})
