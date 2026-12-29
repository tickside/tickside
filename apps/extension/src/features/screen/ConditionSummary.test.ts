// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import ConditionSummary from './ConditionSummary.vue'

const available = ref(0)
vi.mock('@vueuse/core', async (original) => ({
  ...(await original<object>()),
  useElementSize: () => ({ width: available }),
}))

afterEach(() => vi.restoreAllMocks())

it('names as many as there is room for, and says how many more there are', async () => {
  // Every name is 40 wide, as is 「+3」.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 40, 16),
  )
  const wrapper = mount(ConditionSummary, {
    props: { scope: ['上市'], names: ['在月線之上', '大漲', '爆量', '十字線'], bonuses: [] },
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

it('tells the musts from the bonuses at any width', async () => {
  // As wide as it reads: ten a character.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, (this.textContent ?? '').length * 10, 16)
  })
  const wrapper = mount(ConditionSummary, {
    props: { scope: ['上市'], names: ['大漲', '長紅', '站上月線'], bonuses: ['爆量', '十字線'] },
  })
  const shown = async (room: number) => {
    available.value = room
    await flushPromises()
    return wrapper.get('.truncate').text().replace(/\s+/g, ' ')
  }
  expect(await shown(190)).toBe('大漲、長紅、站上月線加分 爆量、十字線')
  expect(wrapper.get('button').attributes('data-tooltip')).toBeUndefined()
  expect(await shown(180)).toBe('大漲、長紅、站上月線加分 爆量 +1')
  expect(wrapper.get('button').attributes('data-tooltip')).toBe(
    '大漲、長紅、站上月線\n加分：爆量、十字線',
  )
  expect(await shown(160)).toBe('大漲、長紅、站上月線加分 2 個')
  expect(await shown(159)).toBe('大漲、長紅 +1加分 2 個')
  expect(wrapper.get('button').attributes('aria-label')).toBe(
    '選股條件：上市，大漲、長紅、站上月線，加分：爆量、十字線',
  )
  await wrapper.setProps({ names: [], bonuses: ['爆量'] })
  expect(await shown(200)).toBe('加分 爆量')
})
