// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'

import SelectField from './SelectField.vue'

const groups = (count: number) => [
  { options: [{ value: 'all', label: '全部產業' }] },
  { options: [{ value: 'net', label: `通信網路業 ${count}` }] },
]

it('shows the label the chosen option has now, not the one it had at first', async () => {
  const wrapper = mount(SelectField, {
    props: { modelValue: 'net', groups: groups(8), label: '產業' },
  })
  expect(wrapper.text()).toBe('通信網路業 8')
  await wrapper.setProps({ groups: groups(3) })
  expect(wrapper.text()).toBe('通信網路業 3')
  await wrapper.setProps({ modelValue: 'all' })
  expect(wrapper.text()).toBe('全部產業')
})
