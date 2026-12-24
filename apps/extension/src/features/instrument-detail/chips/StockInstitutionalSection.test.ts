// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref, type Ref } from 'vue'

import type { StockInstitutionalDay } from '@tickside/core/domain/chips'
import type * as Chips from '@/queries/chips'

import StockInstitutionalSection from './StockInstitutionalSection.vue'

const days = ref<StockInstitutionalDay[]>([])
/** What Yahoo has when asked for all of it. */
const everything = ref<StockInstitutionalDay[]>([])
const fetched = new Set<string>()
vi.mock('@/queries/chips', async (importOriginal) => {
  const { institutionalView } = await importOriginal<typeof Chips>()
  const idle = ref(false)
  return {
    useOlderInstitutionalDays: (id: () => string, wanted: Ref<boolean>) => ({
      // Kept once fetched, as the query cache does.
      data: computed(() => {
        if (wanted.value) fetched.add(id())
        return fetched.has(id()) ? everything.value : undefined
      }),
      isFetching: idle,
      isError: idle,
      refetch: () => {},
    }),
    useStockInstitutional: () => ({
      data: computed(() => institutionalView(days.value)),
      isPending: idle,
      error: ref(null),
      refetch: () => {},
    }),
  }
})
vi.mock('@/queries/calendars', () => ({ useMarketCalendars: () => ref({}) }))

/** `count` days up to 2026-12-23, each day's foreign net one lot more than the day before's. */
const history = (count: number): StockInstitutionalDay[] =>
  Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(2026, 11, 23) - (count - 1 - i) * 86_400_000)
    const flow = { buy: 0, sell: 0, net: i + 1 }
    const flows = { foreign: flow, trust: flow, dealer: flow, total: flow }
    return { date: date.toISOString().slice(0, 10), ...flows, foreignHolding: 0.5 }
  })

function open(count: number) {
  days.value = history(count)
  fetched.clear()
  const wrapper = mount(StockInstitutionalSection, { props: { instrumentId: 'tse:2330' } })
  return {
    wrapper,
    dates: () =>
      wrapper
        .findAll('span')
        .map((cell) => cell.text())
        .filter((text) => /^\d{1,2}\/\d{1,2}$/.test(text)),
    buttons: () => wrapper.findAll('button').map((button) => button.text()),
    press: async (label: string) => {
      await wrapper
        .findAll('button')
        .find((button) => button.text() === label)!
        .trigger('click')
    },
  }
}

describe('每日買賣超', () => {
  it('goes from 5 days to a month to all there are, and back', async () => {
    const page = open(66)
    expect(page.dates()).toHaveLength(5)
    expect(page.buttons()).toEqual(['顯示近 20 日'])
    await page.press('顯示近 20 日')
    expect(page.dates()).toHaveLength(20)
    expect(page.buttons()).toEqual(['只看近 5 日', '顯示近 66 日'])
    await page.press('顯示近 66 日')
    expect(page.dates()).toHaveLength(66)
    expect([page.dates()[0], page.dates().at(-1)]).toEqual(['12/23', '10/19'])
    await page.press('只看近 5 日')
    expect(page.dates()).toHaveLength(5)
  })

  it('goes on to the source’s first day, each day once', async () => {
    everything.value = history(210)
    const page = open(66)
    await page.press('顯示近 20 日')
    await page.press('顯示近 66 日')
    await page.press('載入更早')
    await nextTick()
    expect(page.dates()).toHaveLength(210)
    expect(page.dates().at(-1)).toBe('5/28')
    expect(page.buttons()).toEqual(['只看近 5 日'])
    expect(page.wrapper.text()).toContain('已到 Yahoo 資料的起點')
  })

  it('offers no more than a recent listing has', async () => {
    const page = open(12)
    await page.press('顯示近 12 日')
    expect(page.dates()).toHaveLength(12)
    expect(page.buttons()).toEqual(['只看近 5 日'])
    expect(open(4).buttons()).toEqual([])
  })

  it('is short when coming back to a stock whose older days are still there', async () => {
    everything.value = history(210)
    const page = open(66)
    await page.press('顯示近 20 日')
    await page.press('顯示近 66 日')
    await page.press('載入更早')
    await nextTick()
    expect(page.dates()).toHaveLength(210)
    await page.wrapper.setProps({ instrumentId: 'tse:2317' })
    await page.wrapper.setProps({ instrumentId: 'tse:2330' })
    await nextTick()
    expect(page.dates()).toHaveLength(5)
  })

  it('starts short again on another stock', async () => {
    const page = open(66)
    await page.press('顯示近 20 日')
    await page.wrapper.setProps({ instrumentId: 'tse:2317' })
    await nextTick()
    expect(page.dates()).toHaveLength(5)
  })
})
