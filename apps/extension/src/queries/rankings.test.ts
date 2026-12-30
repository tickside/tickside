// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import type { RankingKind } from '@tickside/core/domain/ranking'

import { useRanking } from './rankings'

const fetchRanking = vi.hoisted(() =>
  vi.fn<() => Promise<object>>(async () => ({
    entries: [],
    asOf: Date.parse('2026-12-08T00:00:00+08:00'),
  })),
)
vi.mock('@tickside/core/data/sources/yahoo/rank', () => ({ fetchYahooRanking: fetchRanking }))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))
vi.mock('@/platform/post-close-db', async (original) => ({
  ...(await original<object>()),
  postCloseDb: {
    load: async () => {},
    save: async (_: string, _shape: number, one: object) => one,
  },
}))

beforeEach(() => {
  vi.useFakeTimers()
  fetchRanking.mockClear()
})
afterEach(() => vi.useRealTimers())

/** Requests in the ten minutes after a ranking is opened at `iso`. */
async function requests(kind: RankingKind, iso: string) {
  vi.setSystemTime(new Date(`${iso}+08:00`))
  const Host = defineComponent({
    setup() {
      useRanking(kind, 'tse', 30)
      return () => null
    },
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
  await vi.advanceTimersByTimeAsync(10 * 60_000)
  wrapper.unmount()
  return fetchRanking.mock.calls.length
}

it('follows prices every half minute in the session, and not after it', async () => {
  expect(await requests('gainers', '2026-12-09T10:00:00')).toBeGreaterThanOrEqual(20)
  fetchRanking.mockClear()
  expect(await requests('gainers', '2026-12-09T15:00:00')).toBe(1)
})

it('asks once for what institutions bought the day before', async () => {
  expect(await requests('foreign', '2026-12-09T10:00:00')).toBe(1)
})
