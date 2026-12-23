// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { computed, defineComponent } from 'vue'

import type { InstrumentId } from '@tickside/core/domain/instrument'

import { useStockBrokers, useStockInstitutional, useStockMargin } from './chips'
import { useMajorHolderHistory } from './holder-history'

/** What was asked of Yahoo, and whether its daily bars are down. */
const yahoo = vi.hoisted(() => ({ asked: [] as string[], barsDown: false }))
vi.mock('@tickside/core/data/sources/yahoo/chips', () => {
  const flow = { buy: 1, sell: 0, net: 1 }
  const balance = { buy: 0, sell: 0, repay: 0, balance: 1, limit: 1 }
  return {
    fetchYahooInstitutionalHistory: async () => {
      yahoo.asked.push('institutional')
      const flows = { foreign: flow, trust: flow, dealer: flow, total: flow }
      return [{ date: '2026-12-08', ...flows, foreignHolding: 0.7 }]
    },
    fetchYahooMarginHistory: async () => {
      yahoo.asked.push('margin')
      const lending = { sell: 0, repay: 0, balance: 0 }
      return [{ date: '2026-12-08', margin: balance, short: balance, offset: 0, lending }]
    },
  }
})
vi.mock('@tickside/core/data/sources/yahoo/broker-trades', () => ({
  BROKER_HISTORY_MAX_DAYS: 30,
  fetchYahooBrokerTrades: async () => {
    yahoo.asked.push('brokers')
    return [{ date: '2026-12-08', topBuyers: [], topSellers: [], net: 25 }]
  },
}))
vi.mock('@tickside/core/data/sources/yahoo/chart', () => ({
  fetchYahooCandles: async ([id]: string[]) => {
    yahoo.asked.push('bars')
    if (yahoo.barsDown) throw new Error('offline')
    const time = Date.parse('2026-12-08T09:00:00+08:00') / 1000
    return { [id!]: [{ time, open: 1, high: 1, low: 1, close: 1, volume: 100 }] }
  },
}))
vi.mock('@tickside/core/data/sources/yahoo/holder-stats', () => ({
  HOLDER_STATS_FROM: '2019-11-01',
  fetchYahooHolderStats: async () => {
    yahoo.asked.push('holders')
    const ratios = { majorRatio: 0.8, foreignRatio: 0.7, directorRatio: 0.06 }
    return [{ date: '2026-12-04', majorHolders: 1500, ...ratios }]
  },
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))
vi.stubGlobal('indexedDB', new IDBFactory())
vi.stubGlobal('IDBKeyRange', IDBKeyRange)

/** Opens the 籌碼 tab of a page that has nothing in memory; what it shows and what it asked. */
async function visit(iso: string, id: InstrumentId = 'tse:2330') {
  vi.setSystemTime(new Date(`${iso}+08:00`))
  yahoo.asked.length = 0
  let shown!: () => unknown
  const Host = defineComponent({
    setup() {
      const institutional = useStockInstitutional(id)
      const margin = useStockMargin(id)
      const brokers = useStockBrokers(id)
      const { history } = useMajorHolderHistory(id, 0)
      shown = () => [
        institutional.data.value?.summary.date,
        margin.data.value?.summary.date,
        brokers.data.value?.concentration[1],
        history.value.weeks[0]?.majorRatio,
      ]
      return () => null
    },
  })
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    await flushPromises()
  }
  const seen = shown()
  wrapper.unmount()
  return { shown: seen, asked: yahoo.asked.toSorted() }
}

const ALL: unknown[] = ['2026-12-08', '2026-12-08', 0.25, 0.8]

beforeEach(() => {
  yahoo.barsDown = false
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => vi.useRealTimers())

it('shows all four parts of a stock seen before without a single request', async () => {
  expect(await visit('2026-12-09T09:00:00')).toEqual({
    shown: ALL,
    asked: ['bars', 'brokers', 'holders', 'institutional', 'margin'],
  })
  expect(await visit('2026-12-09T13:00:00')).toEqual({ shown: ALL, asked: [] })
  // Each by its own schedule: the branches are due now, the margin balances not yet, and the
  // weekly holders are checked twice a day.
  const evening = await visit('2026-12-09T17:10:00')
  expect(evening).toEqual({ shown: ALL, asked: ['bars', 'brokers', 'institutional'] })
  expect((await visit('2026-12-09T21:00:00')).asked).toContain('holders')
})

it('asks for the volumes again on the next visit when they were missing', async () => {
  yahoo.barsDown = true
  const first = await visit('2026-12-09T09:00:00', 'tse:2317')
  yahoo.barsDown = false
  const second = await visit('2026-12-09T09:01:00', 'tse:2317')
  expect([first.shown, second.shown]).toEqual([ALL.with(2, null), ALL])
  // The other three were whole, so they were kept.
  expect(second.asked).toEqual(['bars', 'brokers'])
})
