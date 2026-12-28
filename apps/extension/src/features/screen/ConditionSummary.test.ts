// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { ref } from 'vue'

import ConditionSummary from './ConditionSummary.vue'

const available = ref(0)
vi.mock('@vueuse/core', async (original) => ({
  ...(await original<object>()),
  useElementSize: () => ({ width: available }),
}))

it('names as many as there is room for, and says how many more there are', async () => {
  // Every name is 40 wide, as is 「+3」.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 40, 16),
  )
  const wrapper = mount(ConditionSummary, {
    props: { scope: ['上市'], names: ['在月線之上', '大漲', '爆量', '十字線'] },
  })
  // Measured once it is there.
  available.value = 130
  await flushPromises()
  const shown = () => wrapper.get('.truncate').text().replace(/\s+/g, ' ')
  expect(shown()).toBe('在月線之上、大漲 +2')
  // All of them for screen readers, whatever fits.
  expect(wrapper.get('button').attributes('aria-label')).toContain('十字線')
  available.value = 160
  await flushPromises()
  expect(shown()).toBe('在月線之上、大漲、爆量、十字線')
  available.value = 60
  await flushPromises()
  expect(shown()).toBe('4 個條件')
})
