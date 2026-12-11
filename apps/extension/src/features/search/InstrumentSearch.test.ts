// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'

import type { DirectoryEntry } from '@tickside/core/domain/directory'

import InstrumentSearch from './InstrumentSearch.vue'

// The directory arrives late (its placeholder holds only indices and futures), after the group
// names: the race the first-row highlight has to survive.
const directory = ref<DirectoryEntry[]>([{ id: 'tse:t00', code: 't00', name: '加權指數' }])

vi.mock('@/queries/directory', () => ({
  useLocalDirectory: () => ({ data: directory, isFetching: ref(false) }),
  useUsSearch: () => ({ data: ref([]), isFetching: ref(false) }),
}))
vi.mock('@/queries/trading-notices', () => ({
  useTradingFlags: () => ({ flagsOf: computed(() => () => undefined) }),
}))
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () => ref({ tse: new Set(), otc: new Set(), fut: new Set(), us: new Set() }),
}))
vi.mock('@/stores/watchlist', () => ({
  useWatchlist: () => ({ groups: ref([]), activeGroup: ref(null), setActiveGroup: () => {} }),
}))
vi.mock('@/features/watchlist/actions', () => ({
  addToGroup: () => {},
  removeFromGroup: () => {},
}))

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

it('opens the stock on Enter when it arrives above groups that were already highlighted', async () => {
  const wrapper = mount(InstrumentSearch, { attachTo: document.body })
  const input = wrapper.find('input')
  await input.trigger('focus')
  await settle() // the group names load on focus
  await input.setValue('台積電')
  await settle()
  // Only the groups so far: the concept is first and highlighted.
  expect(document.querySelector('[data-highlighted]')?.textContent).toContain('概念')

  directory.value = [...directory.value, { id: 'tse:2330', code: '2330', name: '台積電' }]
  await settle()
  expect(document.querySelector('[role="option"]')?.textContent).toContain('2330')
  expect(document.querySelector('[data-highlighted]')?.textContent).toContain('2330')

  await input.trigger('keydown', { key: 'Enter' })
  await settle()
  expect(wrapper.emitted('open')).toEqual([['tse:2330']])
  expect(wrapper.emitted('openGroup')).toBeUndefined()
  wrapper.unmount()
})
