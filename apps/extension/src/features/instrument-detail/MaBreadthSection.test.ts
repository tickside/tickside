// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'

import type * as MarketBreadth from '@/queries/market-breadth'
import type { BreadthDay } from '@/queries/market-breadth'

import MaBreadthSection from './MaBreadthSection.vue'

/** What the query answers; `asked` is the number of days the section wants, per exchange. */
const answer = {
  days: ref<BreadthDay[]>([]),
  pending: ref(false),
  filling: ref(false),
  progress: ref<MarketBreadth.FillProgress | null>(null),
  seeding: ref<{ stocks: number; total: number } | null>(null),
  awaiting: ref<string | null>(null),
  atStart: ref(false),
  error: ref<Error | null>(null),
  retry: vi.fn<() => void>(),
}
let asked: () => [string, number]
vi.mock('@/queries/market-breadth', async (original) => ({
  ...(await original<typeof MarketBreadth>()),
  useMarketBreadth: (venue: MaybeRefOrGetter<string>, count: MaybeRefOrGetter<number>) => {
    asked = () => [toValue(venue), toValue(count)]
    return answer
  },
}))
vi.mock('@/queries/candles', () => ({ useDailyCloses: () => ref(new Map([['2026-12-21', 1]])) }))
vi.mock('@/queries/calendars', () => ({ useMarketCalendars: () => computed(() => ({})) }))

const line = (period: number) => ({ period, above: 800, below: 200, level: 0, short: 0 })
const loaded = (count: number): BreadthDay[] =>
  Array.from({ length: count }, (_, i) => ({
    date: new Date(Date.UTC(2026, 11, 21) - (count - 1 - i) * 86_400_000)
      .toISOString()
      .slice(0, 10),
    moves: i === 0 ? null : { up: 700, down: 300, unchanged: 0 },
    lines: [5, 20, 60].map((period) => (i + 1 < period ? null : line(period))),
  }))

const show = (venue: 'tse' | 'otc') =>
  mount(MaBreadthSection, {
    props: { venue, indexId: venue === 'tse' ? 'tse:t00' : 'otc:o00', expanded: false },
  })
const button = (wrapper: ReturnType<typeof show>, text: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(text))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T18:00:00+08:00') })
  answer.days.value = []
  answer.pending.value = false
  answer.filling.value = false
  answer.progress.value = null
  answer.seeding.value = null
  answer.awaiting.value = null
  answer.error.value = null
  answer.retry.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('MaBreadthSection', () => {
  it('shows what can be counted while the rest is on its way', () => {
    answer.days.value = loaded(23)
    answer.filling.value = true
    answer.progress.value = { saved: 23, count: 60 }
    const text = show('tse').text()
    expect(text).toContain('還差 37 天的收盤，載入後顯示')
    expect(text).toContain('載入中 23／60 天')
    expect(text.match(/80%/g)).toHaveLength(2)
  })

  it('keeps the figures when the loading fails, and offers to go on', async () => {
    answer.days.value = loaded(23)
    answer.error.value = new Error('busy')
    const wrapper = show('tse')
    expect(wrapper.find('svg[role=img]').exists()).toBe(true)
    await button(wrapper, '連線失敗')!.trigger('click')
    expect(answer.retry).toHaveBeenCalledTimes(1)
  })

  it('says it waits for the network when offline, instead of loading or offering older days', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    answer.days.value = loaded(23)
    const some = show('tse')
    expect(some.text()).toContain('已有 23／60 天，網路恢復後會接著載入')
    expect(button(some, '載入更早')).toBeUndefined()
    answer.days.value = []
    answer.pending.value = true
    expect(show('tse').text()).toContain('目前沒有網路')
  })

  it('says which day is late rather than passing the last one off as today’s', () => {
    answer.days.value = loaded(60).slice(0, -1)
    answer.awaiting.value = '2026-12-21'
    expect(show('tse').get('h2').text()).toContain('12/21 尚未公布 · 12/20 資料')
  })

  it('goes on from the depth asked for on the last visit, per exchange', async () => {
    answer.days.value = loaded(60)
    const first = show('tse')
    expect(asked()).toEqual(['tse', 60])
    await button(first, '載入更早')!.trigger('click')
    await flushPromises()
    expect(asked()).toEqual(['tse', 120])
    first.unmount()

    show('tse')
    expect(asked()).toEqual(['tse', 120])
    show('otc')
    expect(asked()).toEqual(['otc', 60])
  })
})
