// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import ChipsSummary from './ChipsSummary.vue'

const dates = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
  )
const query = <T>(data: T) => ({
  data: ref<T | undefined>(data),
  isLoading: ref(false),
  isLoadingError: ref(false),
})
const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('@/queries/chips', () => ({
  useStockInstitutional: () => state.current.institutional,
  useStockMargin: () => state.current.margin,
  useStockBrokers: () => state.current.brokers,
}))
vi.mock('@/queries/holder-history', () => ({
  useMajorHolderHistory: () => ({ history: state.current.holders }),
}))

/** Foreign investors and large holders buying, the top branches selling a fifth of all trading. */
interface Flows {
  days: { date: string; net: number }[]
  volumes: Map<string, number> | null
  volumeMissing: boolean
}
interface Weeks {
  weeks: { date: string | undefined; majorRatio: number }[]
  loading: number
  error: Error | null
}
const setUp = () => {
  const parts = {
    institutional: query({
      days: dates(3).map((date) => ({ date, foreign: { net: 5 }, trust: { net: 0 } })),
    }),
    margin: query({ days: [] }),
    brokers: query<Flows>({
      days: dates(5).map((date) => ({ date, net: -20 })),
      volumes: new Map(dates(5).map((date) => [date, 100])),
      volumeMissing: false,
    }),
    holders: ref<Weeks>({
      weeks: [0.54, 0.53, 0.52, 0.51, 0.5].map((majorRatio, i) => ({
        date: dates(5)[4 - i],
        majorRatio,
      })),
      loading: 0,
      error: null,
    }),
  }
  state.current = parts
  return parts
}
const text = () =>
  mount(ChipsSummary, { props: { instrumentId: 'tse:2330' } })
    .text()
    .trim()

describe('ChipsSummary', () => {
  let parts: ReturnType<typeof setUp>
  beforeEach(() => {
    parts = setUp()
  })

  it('takes all four parts together', () => {
    expect(text()).toBe('籌碼分歧：外資連買 3 天、大戶持股連增 4 週；但主力近 5 天賣超。')
  })

  it('calls no side while one of them could not be told, and says which', () => {
    const rest = '外資連買 3 天、大戶持股連增 4 週。（主力沒讀到）'
    parts.brokers.data.value = { ...parts.brokers.data.value!, volumes: null, volumeMissing: true }
    expect(text()).toBe(rest)
    parts.brokers.data.value = undefined
    parts.brokers.isLoadingError.value = true
    expect(text()).toBe(rest)
    parts = setUp()
    parts.holders.value = { weeks: [], loading: 0, error: new Error('offline') }
    expect(text()).toBe('外資連買 3 天；但主力近 5 天賣超。（大戶沒讀到）')
    parts = setUp()
    parts.institutional.data.value = undefined
    parts.institutional.isLoadingError.value = true
    expect(text()).toContain('（法人沒讀到）')
  })

  it('says nothing until every part has answered', () => {
    parts.margin.isLoading.value = true
    expect(text()).toBe('')
  })
})
