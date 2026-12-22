// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { computed, defineComponent, nextTick, ref } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'
import type * as QuotesService from '@tickside/core/services/quotes'

import { useQuotes } from './quotes'

const answers: (() => void)[] = []
vi.mock('@tickside/core/services/quotes', async (original) => ({
  ...(await original<typeof QuotesService>()),
  // Every answer lacks what was asked for, as Yahoo's does a delisted stock.
  fetchQuoteGroup: () =>
    new Promise((resolve) => {
      answers.push(() => resolve({ quotes: {}, source: 'yahoo' }))
    }),
}))
vi.mock('./extended-quotes', () => ({
  extendedIds: () => [],
  useExtendedTrades: () => ({ data: ref(undefined), refetch: async () => {} }),
}))
vi.mock('./poll', () => ({ usePollWhileOpen: () => computed(() => false as const) }))

const answer = async () => {
  answers.splice(0).forEach((give) => give())
  await flushPromises()
}

it('waits for the answer to the ids it has now, and for nothing else', async () => {
  const ids = ref<InstrumentId[]>(['tse:2330'])
  let quotes!: ReturnType<typeof useQuotes>
  const wrapper = mount(
    defineComponent({
      setup() {
        quotes = useQuotes(ids)
        return () => null
      },
    }),
    { global: { plugins: [[VueQueryPlugin, { queryClient: new QueryClient() }]] } },
  )
  await nextTick()
  expect(quotes.awaiting.value).toBe(true)
  await answer()
  expect(quotes.awaiting.value).toBe(false)

  // Another group: the last list stands in until its own answer comes.
  ids.value = ['tse:2314']
  await flushPromises()
  expect(quotes.awaiting.value).toBe(true)
  await answer()
  expect(quotes.awaiting.value).toBe(false)

  // US only: the Taiwan query is off for good, which is not waiting (2026-12-22).
  ids.value = ['us:NVDA']
  await flushPromises()
  await answer()
  expect(quotes.awaiting.value).toBe(false)
  wrapper.unmount()
})
