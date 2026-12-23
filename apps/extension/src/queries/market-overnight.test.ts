// @vitest-environment happy-dom
import { focusManager, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { useIntervalFn, useNow } from '@vueuse/core'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import type { InstitutionalTotals } from '@tickside/core/domain/chips'
import { taipeiDate } from '@tickside/core/domain/market'

import { useInstitutionalHistory } from './institutional-history'
import { useMarketInstitutional } from './market-chips'
import { createQueryClient } from './query-client'

const DAY = '2026-12-09'
/** 投信's net of {@link DAY}, which TWSE corrects in the evening (data-sources §4.1). */
const twse = vi.hoisted(() => ({ trust: 19.92 }))
const kept = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@tickside/core/data/sources/twse/institutional-totals', () => ({
  TWSE_INSTITUTIONAL_FROM: '2004-04-07',
  fetchTwseInstitutionalSpan: async () => null,
  fetchTwseInstitutionalTotals: async (date = '2026-12-09'): Promise<InstitutionalTotals> => {
    const flow = { buy: 0, sell: 0, net: 0 }
    const others = { foreignDealer: flow, dealer: flow, dealerSelf: flow, dealerHedge: flow }
    const trust = { ...flow, net: date === '2026-12-09' ? twse.trust : 1 }
    return { date, foreign: flow, ...others, trust, total: flow }
  },
}))
vi.mock('@/platform/user-data/institutional-reports-storage', () => ({
  loadReport: async (_market: string, _period: string, day: string) => kept.get(day),
  saveReport: async (_market: string, _period: string, day: string, report: unknown) => {
    kept.set(day, report)
  },
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))
vi.stubGlobal('indexedDB', new IDBFactory())
vi.stubGlobal('IDBKeyRange', IDBKeyRange)

const settle = async () => {
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
  }
}

/** The 現貨 sub-tab: the latest totals, and the daily history that starts from them. */
function openPanel() {
  let read!: () => { top?: number; row?: number }
  const Host = defineComponent({
    setup() {
      const top = useMarketInstitutional('twse')
      const now = useNow({ scheduler: (tick) => useIntervalFn(tick, 60_000) })
      const history = useInstitutionalHistory({
        market: 'twse',
        period: 'd',
        count: 2,
        latest: () => top.data.value?.date ?? null,
        today: () => taipeiDate(now.value),
      })
      read = () => ({
        top: top.data.value?.trust.net,
        row: history.value.rows.find((row) => row.anchor === DAY)?.report?.trust.net,
      })
      return () => null
    },
  })
  const plugins = [[VueQueryPlugin, { queryClient: createQueryClient() }]] as [
    typeof VueQueryPlugin,
    object,
  ][]
  const wrapper = mount(Host, { global: { plugins } })
  return { shown: () => read(), close: () => wrapper.unmount() }
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
})
afterEach(() => {
  focusManager.setFocused(undefined)
  vi.useRealTimers()
})

it('shows the correction in both places on a panel that slept through the evening', async () => {
  vi.setSystemTime(new Date(`${DAY}T15:30:00+08:00`))
  const panel = openPanel()
  await settle()
  expect(panel.shown()).toEqual({ top: 19.92, row: 19.92 })

  focusManager.setFocused(false)
  twse.trust = 21.49
  vi.setSystemTime(new Date('2026-12-10T08:30:00+08:00'))
  await vi.advanceTimersByTimeAsync(60_000)
  focusManager.setFocused(true)
  await settle()
  expect(panel.shown()).toEqual({ top: 21.49, row: 21.49 })
  panel.close()
})

it('corrects the history by itself when another page asked for the totals first', async () => {
  twse.trust = 19.92
  kept.clear()
  vi.setSystemTime(new Date(`${DAY}T20:00:00+08:00`))
  const panel = openPanel()
  await settle()
  focusManager.setFocused(false)
  twse.trust = 21.49
  vi.setSystemTime(new Date('2026-12-10T08:30:00+08:00'))
  const popup = openPanel()
  await settle()
  popup.close()
  focusManager.setFocused(true)
  await settle()
  await vi.advanceTimersByTimeAsync(31 * 60_000)
  await settle()
  expect(panel.shown()).toEqual({ top: 21.49, row: 21.49 })
  panel.close()
})
