// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import SegmentedControl, { type SegmentOption } from './SegmentedControl.vue'

// The arrow keys are reka's roving focus, which happy-dom does not drive: `pnpm smoke` checks
// them in Chromium (the alert editor's 頻率).

type Repeat = 'once' | 'daily' | 'rearm'

function mountControl(options: SegmentOption<Repeat>[]) {
  const value = ref<Repeat>('once')
  const Host = defineComponent(
    () => () =>
      h(SegmentedControl<Repeat>, {
        modelValue: value.value,
        'onUpdate:modelValue': (next: Repeat) => (value.value = next),
        options,
        label: '頻率',
      }),
  )
  const wrapper = mount(Host, { attachTo: document.body })
  const radio = (name: string) => wrapper.findAll('[role="radio"]').find((r) => r.text() === name)!
  const checked = () =>
    wrapper
      .findAll('[role="radio"]')
      .filter((r) => r.attributes('aria-checked') === 'true')
      .map((r) => r.text())
  return { wrapper, value, radio, checked }
}

const REPEATS: SegmentOption<Repeat>[] = [
  { value: 'once', label: '一次' },
  { value: 'daily', label: '每天一次' },
  { value: 'rearm', label: '每次成立' },
]

afterEach(() => {
  document.body.innerHTML = ''
})

it('is a named radio group with the model checked, and a click picks', async () => {
  const { wrapper, value, radio, checked } = mountControl(REPEATS)
  expect(wrapper.get('[role="radiogroup"]').attributes('aria-label')).toBe('頻率')
  expect(checked()).toEqual(['一次'])
  await radio('每次成立').trigger('click')
  await flushPromises()
  expect(value.value).toBe('rearm')
  expect(checked()).toEqual(['每次成立'])
})

it('does not pick an option that is not available', async () => {
  const { value, radio } = mountControl([REPEATS[0]!, { ...REPEATS[1]!, disabled: true }])
  expect(radio('每天一次').attributes('disabled')).toBeDefined()
  await radio('每天一次').trigger('click')
  await flushPromises()
  expect(value.value).toBe('once')
})
