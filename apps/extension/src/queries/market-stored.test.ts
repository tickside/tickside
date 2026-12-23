// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { flushPromises, mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, type Ref } from 'vue'

import { taipeiDate } from '@tickside/core/domain/market'

import { useExRights, useValuation } from './exchange-tables'
import { reportKey } from './institutional-history'
import {
  putCallPages,
  useFuturesPositioning,
  useMarketInstitutional,
  useOptionsPositioning,
  useOptionsStructure,
  usePutCallHistory,
} from './market-chips'

/** What the exchanges have out now, and what they were asked. */
const out = vi.hoisted(() => ({ day: '2026-12-08', trust: 19.92, asked: [] as string[] }))
const kept = vi.hoisted(() => new Map<string, number>())

vi.mock('@tickside/core/data/sources/taifex/downloads', async (original) => {
  const position = { tradedNet: 1, openLong: 2, openShort: 1, openNet: 1, openNetValue: 1000 }
  const groups = { foreign: position, trust: position, dealer: position }
  return {
    ...(await original<object>()),
    fetchTaifexFuturesInstitutionalHistory: async () => {
      out.asked.push('futures')
      return [{ date: out.day, contract: '臺股期貨', ...groups }]
    },
    fetchTaifexOptionsInstitutionalHistory: async () => {
      out.asked.push('options')
      return [{ date: out.day, call: groups, put: groups }]
    },
  }
})
vi.mock('@tickside/core/services/derivatives', () => ({
  fetchOptionsStructure: async () => {
    out.asked.push('structure')
    return { date: out.day, expiries: [] }
  },
  fetchPutCallHistory: async ({ to, days }: { to: string; days: number }) => {
    out.asked.push(`put/call ${days} to ${to}`)
    const date = to < out.day ? to : out.day
    const figures = { putVolume: 1, callVolume: 1, volumeRatio: 1, openInterestRatio: 1 }
    return { days: [{ date, putOpenInterest: 1, callOpenInterest: 1, ...figures }], next: null }
  },
}))
vi.mock('@tickside/core/services/institutional-totals', async (original) => ({
  ...(await original<object>()),
  fetchLatestInstitutionalTotals: async (market: string) => {
    out.asked.push(`institutional ${market}`)
    const flow = { buy: 0, sell: 0, net: 0 }
    const others = { foreign: flow, foreignDealer: flow, dealerSelf: flow, dealerHedge: flow }
    const trust = { ...flow, net: out.trust }
    return { date: out.day, ...others, trust, dealer: flow, total: flow }
  },
}))
vi.mock('@/platform/user-data/institutional-reports-storage', () => ({
  loadReport: async () => undefined,
  saveReport: async (_m: string, _p: string, day: string, report: { trust: { net: number } }) => {
    kept.set(day, report.trust.net)
  },
}))
vi.mock('@tickside/core/data/sources/twse/fundamentals', () => ({
  fetchTwseValuation: async () => {
    out.asked.push('valuation')
    return { 'tse:2330': { pe: 25, dividendYield: 0.01, pb: 7, date: out.day } }
  },
  fetchTwseExRights: async () => {
    out.asked.push('ex-rights')
    const event = { date: '2026-12-17', cashDividend: 5, stockDividend: null, subscription: null }
    return { 'tse:2330': [event] }
  },
}))
vi.mock('./calendars', () => ({
  useMarketCalendars: () => computed(() => ({ tse: new Set() })),
}))
vi.stubGlobal('IDBKeyRange', IDBKeyRange)

/** Opens a page with nothing in memory at `iso`; what it shows and what it asked for. */
async function visit<T>(iso: string, setup: () => Ref<T>) {
  vi.setSystemTime(new Date(`${iso}+08:00`))
  out.asked.length = 0
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let shown!: Ref<T>
  const Host = defineComponent({
    setup() {
      shown = setup()
      return () => null
    },
  })
  const plugins = [[VueQueryPlugin, { queryClient: client }]] as [typeof VueQueryPlugin, object][]
  const wrapper = mount(Host, { global: { plugins } })
  for (let i = 0; i < 25; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    await flushPromises()
  }
  const seen = shown.value
  wrapper.unmount()
  return { shown: seen, asked: out.asked.toSorted(), client }
}

const options = () => {
  const futures = useFuturesPositioning()
  const positions = useOptionsPositioning()
  const structure = useOptionsStructure()
  const { history } = usePutCallHistory(0)
  return computed(() => [
    futures.data.value?.latest.date,
    positions.data.value?.latest.date,
    structure.data.value?.date,
    history.value.view?.latest.date,
  ])
}
const totals = () => useMarketInstitutional('twse').data
const net = async (iso: string) => {
  const { shown, asked, client } = await visit(iso, totals)
  const report = client.getQueryData<{ trust: { net: number } }>(
    reportKey('twse', 'd', '2026-12-09'),
  )
  return { net: shown?.trust.net, asked: asked.length, history: report?.trust.net }
}
const tables = () => {
  const [valuation, exRights] = [useValuation('tse:2330'), useExRights('tse:2330')]
  return computed(() => [valuation.data.value?.pe, exRights.data.value.length])
}
const all = (day: string) => [day, day, day, day]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  Object.assign(out, { day: '2026-12-08', trust: 19.92 })
  kept.clear()
})
afterEach(() => vi.useRealTimers())

// One connection serves the whole file, so the visits below go forward in time.
vi.stubGlobal('indexedDB', new IDBFactory())

describe('the market’s post-close data', () => {
  it('needs no request on the next visit, and each is asked for when it may be out', async () => {
    const first = await visit('2026-12-09T09:00:00', options)
    expect(first.shown).toEqual(all('2026-12-08'))
    expect(await visit('2026-12-09T13:40:00', options)).toMatchObject({
      shown: all('2026-12-08'),
      asked: [],
    })
    // TAIFEX's options reports were never measured: asked for from the close on.
    const close = await visit('2026-12-09T13:50:00', options)
    expect(close.asked).toEqual(['options', 'structure'])
    out.day = '2026-12-09'
    const later = await visit('2026-12-09T14:51:00', options)
    expect(later.shown).toEqual(all('2026-12-09'))
    expect(later.asked).toHaveLength(4)
  })

  it('fetches the put/call days of a finished page once more, then never again', async () => {
    const boundary = putCallPages('2026-12-09', 1)[0]!.from
    const dayBefore = taipeiDate(new Date(Date.parse(`${boundary}T00:00:00+08:00`) - 1))
    const putCall = () => computed(() => usePutCall.value.days.length)
    let usePutCall!: ReturnType<typeof usePutCallHistory>['history']
    const setup = () => {
      usePutCall = usePutCallHistory(0).history
      return putCall()
    }
    await visit(`${dayBefore}T20:00:00`, setup)
    const crossed = await visit(`${boundary}T10:00:00`, setup)
    expect(crossed.asked).toContain(`put/call 60 to ${dayBefore}`)
    const next = await visit(`${boundary}T10:01:00`, setup)
    expect(next.asked.filter((one) => one.endsWith(dayBefore))).toEqual([])
  })

  it('keeps a day for good only as asked for after it, with the evening’s correction', async () => {
    out.day = '2026-12-09'
    // The history below takes today's from here, fetched or not.
    expect(await net('2026-12-09T16:00:00')).toEqual({ net: 19.92, asked: 1, history: 19.92 })
    expect(await net('2026-12-09T16:10:00')).toEqual({ net: 19.92, asked: 0, history: 19.92 })
    expect(kept.size).toBe(0)
    out.trust = 21.49
    // The next morning it starts from yesterday's 19.92, which must not be taken for final.
    expect(await net('2026-12-10T09:00:00')).toMatchObject({ net: 21.49, asked: 1 })
    expect(kept.get('2026-12-09')).toBe(21.49)
    expect(await net('2026-12-10T12:00:00')).toMatchObject({ net: 21.49, asked: 0 })
  })

  it('keeps the tables of a whole exchange', async () => {
    out.day = '2026-12-09'
    const first = await visit('2026-12-10T08:00:00', tables)
    expect(first).toMatchObject({ shown: [25, 1], asked: ['ex-rights', 'valuation'] })
    expect(await visit('2026-12-10T10:00:00', tables)).toMatchObject({ shown: [25, 1], asked: [] })
    expect((await visit('2026-12-10T14:00:00', tables)).asked).toEqual(['ex-rights', 'valuation'])
  })
})
