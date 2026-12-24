// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'

import type { Condition } from '@tickside/core/compute/stock-features/condition'
import { instrumentId } from '@tickside/core/domain/instrument'
import type * as ScreenQuery from '@/queries/screen'
import type { FillingVenue, Screening, ScreenRow } from '@/queries/screen'
import type { UiState } from '@/platform/user-data/ui-state-storage'
import { useUi } from '@/stores/ui'
import { currentToast } from '@/ui/toast/toast'

import ScreenPanel from './ScreenPanel.vue'

/** What the queries answer; `asked` is what the panel lets the download start for. */
const answer = {
  result: ref<Screening>({ date: null, days: 0, rows: [], unknown: 0, alone: [] }),
  filling: ref<FillingVenue[]>([]),
  complete: ref(false),
  behind: ref(false),
  awaiting: ref<string | null>(null),
  failed: ref<{ venue: 'tse' | 'otc'; error: Error }[]>([]),
  retry: vi.fn<() => void>(),
}
const missing = ref<number | ((days: number) => number)>(0)
let asked: () => readonly Condition[]
vi.mock('@/queries/screen', async (original) => ({
  ...(await original<typeof ScreenQuery>()),
  useScreen: (_: unknown, conditions: MaybeRefOrGetter<readonly Condition[]>) => {
    asked = () => toValue(conditions)
    return answer
  },
}))
vi.mock('@/queries/market-days', () => ({
  useMissingMarketDays: () =>
    computed(() => (days: number) => {
      const { value } = missing
      return typeof value === 'number' ? value : value(days)
    }),
}))
vi.mock('@/queries/known-names', () => ({
  useKnownNames: () => ({
    nameOf: (id: string) => ({ 'tse:2330': '台積電' })[id],
    directory: { isPlaceholderData: ref(false), isFetching: ref(false) },
  }),
}))
vi.mock('@/queries/trading-notices', () => ({
  useTradingFlags: () => ({ flagsOf: computed(() => () => undefined) }),
}))
vi.mock('@/queries/calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))

const row = (code: string, close: number, change: number | null): ScreenRow => ({
  id: instrumentId('tse', code),
  close,
  change,
  volume: 1000,
  turnover: 5e8,
})
const above = { feature: 'above-ma', slots: { days: 20 } }
const surge = { feature: 'volume-surge', slots: { times: 2.5, days: 20 } }

let mounted: VueWrapper
async function show(state: Partial<Pick<UiState, 'screenConditions' | 'screenDays'>> = {}) {
  const ui = useUi()
  await ui.ready
  ui.set('screenConditions', state.screenConditions ?? null)
  ui.set('screenDays', state.screenDays ?? null)
  const wrapper = mount(ScreenPanel, { props: { market: 'tse' }, attachTo: document.body })
  mounted = wrapper
  await flushPromises()
  const press = async (text: string) => {
    await wrapper
      .findAll('button')
      .find((button) => button.text().includes(text))!
      .trigger('click')
    await flushPromises()
  }
  return { wrapper, press, ui }
}

beforeEach(() => {
  answer.result.value = { date: null, days: 0, rows: [], unknown: 0, alone: [] }
  answer.filling.value = []
  answer.complete.value = false
  answer.behind.value = false
  answer.awaiting.value = null
  answer.failed.value = []
  answer.retry.mockClear()
  missing.value = 0
})

afterEach(() => mounted.unmount())

describe('ScreenPanel', () => {
  it('starts minutes of downloading only once told how long and agreed to', async () => {
    missing.value = 60
    const { wrapper, press, ui } = await show()
    await press('在月線之上')
    await press('爆量')
    await press('看結果')
    expect(wrapper.text()).toContain('要先下載近 60 天的收盤，約 3 分鐘')
    expect(asked()).toEqual([])
    await press('開始下載')
    expect(asked()).toEqual([above, surge])
    // Only the exchange on screen: the other one is minutes more.
    expect(ui.state.value.screenDays).toEqual({ tse: 60 })
  })

  it('goes on by itself with a download agreed to before', async () => {
    missing.value = 40
    const { wrapper } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    expect(asked()).toEqual([above])
    answer.filling.value = [{ venue: 'tse', progress: { saved: 20, count: 60 } }]
    answer.result.value = { date: '2026-12-23', days: 20, rows: [], unknown: 900, alone: [0] }
    await flushPromises()
    // Nothing found yet is not the same as nothing to find.
    expect(wrapper.text()).toContain('下載中 20／60 天')
    expect(wrapper.text()).not.toMatch(/沒有股票|無法判斷|0 檔/)
  })

  it('says nothing is found only when every day is in, down to the last', async () => {
    const { wrapper } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    answer.filling.value = [{ venue: 'tse', progress: { saved: 58, count: 60 } }]
    answer.result.value = { date: '2026-12-23', days: 58, rows: [], unknown: 0, alone: [0] }
    await flushPromises()
    expect(wrapper.text()).not.toMatch(/沒有股票|0 檔/)
    // The next day's visit: 60 days up to yesterday tell as much, while today's comes in.
    answer.filling.value = [{ venue: 'tse', progress: { saved: 59, count: 60 } }]
    answer.result.value = { ...answer.result.value, days: 60 }
    await flushPromises()
    expect(wrapper.text()).toContain('12/23 沒有股票符合「在月線之上」')
    expect(wrapper.text()).toContain('正在補上最近幾天的收盤')
  })

  it.each([
    ['fails', true, /只下載到 28／60 天（連線失敗） · 重試/],
    ['is cut off from the network', false, /目前沒有網路，只下載到 28／60 天/],
  ])('takes nothing for final when the download %s halfway', async (_, online, text) => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
    answer.failed.value = online ? [{ venue: 'tse', error: new Error('busy') }] : []
    const partly = { date: '2026-12-23', days: 28, unknown: 700, alone: [1] }
    answer.result.value = { ...partly, rows: [row('2330', 110, 0.1)] }
    const { wrapper } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    expect(wrapper.text()).toMatch(text)
    expect(wrapper.text()).toMatch(/目前符合\s*1 檔/)
    expect(wrapper.text()).not.toContain('無法判斷')
    answer.result.value = { ...partly, alone: [0], rows: [] }
    await flushPromises()
    expect(wrapper.text()).not.toMatch(/沒有股票|0 檔/)
    vi.restoreAllMocks()
  })

  it('goes by what there is once an exchange has nothing older', async () => {
    answer.complete.value = true
    answer.result.value = { date: '2026-12-23', days: 40, rows: [], unknown: 0, alone: [0] }
    const { wrapper } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    expect(wrapper.text()).toContain('12/23 沒有股票符合')
  })

  it('keeps the counts the days at hand can tell while asking for more', async () => {
    missing.value = (days) => days - 60
    answer.result.value = { date: '2026-12-23', days: 60, rows: [], unknown: 0, alone: [479] }
    const year = { feature: 'above-ma', slots: { days: 240 } }
    const { wrapper } = await show({ screenConditions: [year, above], screenDays: { tse: 60 } })
    expect(asked()).toEqual([above])
    const counts = wrapper.findAll('li').map((one) => one.text())
    expect(counts[0]).toContain('—')
    expect(counts[1]).toContain('479 檔')
    expect(wrapper.text()).not.toContain('同時符合')
  })

  it('asks again when a number changed takes many more days', async () => {
    const { wrapper, press } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    await press('在月線之上')
    const input = wrapper.get<HTMLInputElement>('input')
    input.element.value = '999'
    missing.value = 180
    await input.trigger('change')
    await flushPromises()
    // Held to what the average can take, in the field too.
    expect(input.element.value).toBe('240')
    expect(wrapper.text()).toContain('「在年線之上」要看近 250 天的收盤，還要下載 180 天')
    expect(asked()).toEqual([])
  })

  it('downloads nothing for a short condition either while it has not been agreed to', async () => {
    // Sixty days kept, the last of them weeks ago: 200 of 250 missing, and 40 of the latest 60.
    missing.value = (days) => days - 20
    const year = { feature: 'above-ma', slots: { days: 240 } }
    const { wrapper, press, ui } = await show({ screenConditions: [year, above] })
    expect(asked()).toEqual([])
    expect(wrapper.text()).toContain('開始下載')
    await press('開始下載')
    expect(asked()).toEqual([year, above])
    // A shorter one later takes nothing back.
    ui.set('screenConditions', [above])
    await flushPromises()
    expect(ui.state.value.screenDays).toEqual({ tse: 250 })
  })

  it('takes nothing for final while weeks are being caught up on', async () => {
    answer.result.value = { date: '2026-10-21', days: 60, rows: [], unknown: 0, alone: [0] }
    answer.filling.value = [{ venue: 'tse', progress: { saved: 13, count: 60 } }]
    const { wrapper } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    expect(wrapper.text()).toContain('下載中 13／60 天')
    expect(wrapper.text()).not.toMatch(/沒有股票|0 檔/)
  })

  it('says which day it goes by when the network keeps it from a later one', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    answer.behind.value = true
    answer.result.value = {
      date: '2026-12-21',
      days: 60,
      rows: [row('2330', 110, 0.1)],
      unknown: 0,
      alone: [1],
    }
    const { wrapper } = await show({ screenConditions: [above], screenDays: { tse: 60 } })
    expect(wrapper.text()).toContain('目前沒有網路，先用 12/21 的收盤')
  })

  it('lists what was found with the day it closed on, and what could not be told', async () => {
    answer.result.value = {
      date: '2026-12-23',
      days: 60,
      rows: [row('2330', 110, 0.1), row('9999', 50, null)],
      unknown: 23,
      alone: [812, 40],
    }
    const { wrapper } = await show({ screenConditions: [above, surge] })
    const text = wrapper.text()
    expect(text).toContain('12/23 收盤')
    expect(text).toMatch(/同時符合\s*2 檔/)
    expect(text).toContain('812 檔')
    expect(text).toContain('40 檔')
    expect(text).toContain('另有 23 檔')
    const rows = wrapper.findAll('li[role=row]')
    // 110 against a reference of 100.
    expect(rows[0]!.text()).toMatch(/台積電.*110.*\+10\.00%.*\+10\.0.*5\.0/)
    // A name the list of securities lacks: its code.
    expect(rows[1]!.text()).toContain('9999')
    await rows[0]!.trigger('click')
    expect(wrapper.emitted('open')).toEqual([['tse:2330']])
  })

  it('shows a long list in parts, to the last one', async () => {
    const rows = Array.from({ length: 70 }, (_, i) => row(String(1100 + i), 10, 0))
    answer.result.value = { date: '2026-12-23', days: 60, rows, unknown: 0, alone: [70] }
    const { wrapper, press } = await show({ screenConditions: [above] })
    expect(wrapper.findAll('li[role=row]')).toHaveLength(30)
    await press('顯示第 31–60 檔')
    await press('顯示第 61–70 檔')
    expect(wrapper.findAll('li[role=row]')).toHaveLength(70)
    expect(wrapper.text()).toContain('已列出全部 70 檔')
  })

  it('says which condition leaves nothing', async () => {
    answer.result.value = { date: '2026-12-23', days: 60, rows: [], unknown: 0, alone: [812, 0] }
    const { wrapper } = await show({ screenConditions: [above, surge] })
    expect(wrapper.text()).toContain('「爆量」單獨看也沒有任何一檔')
  })

  it('goes back to the catalogue without conditions, and undoes a removal', async () => {
    const { wrapper, ui } = await show({ screenConditions: [above] })
    await wrapper.get('[aria-label="移除「在月線之上」"]').trigger('click')
    await flushPromises()
    // The button pressed is gone; the keyboard goes on from the catalogue.
    expect(document.activeElement?.textContent).toBe('站上月線')
    expect(ui.state.value.screenConditions).toEqual([])
    expect(wrapper.findAll('[role=checkbox]').length).toBeGreaterThan(20)
    currentToast.value!.action!.run()
    await flushPromises()
    expect(ui.state.value.screenConditions).toEqual([above])
  })

  it('keeps the list when an exchange fails, and says so', async () => {
    answer.result.value = {
      date: '2026-12-23',
      days: 60,
      rows: [row('2330', 110, 0.1)],
      unknown: 0,
      alone: [1],
    }
    answer.failed.value = [{ venue: 'tse', error: new Error('busy') }]
    const { wrapper, press } = await show({ screenConditions: [above] })
    expect(wrapper.text()).toContain('台積電')
    await press('上市的收盤沒有更新')
    expect(answer.retry).toHaveBeenCalledTimes(1)
  })
})
