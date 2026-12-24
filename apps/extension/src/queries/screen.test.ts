// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { mount } from '@vue/test-utils'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'

import type { Condition } from '@tickside/core/compute/stock-features/condition'
import type * as RateLimiterModule from '@tickside/core/data/http/rate-limiter'
import type { RankingMarket } from '@tickside/core/domain/ranking'

import type * as MarketDaysDbModule from '@/platform/market-days-db'

import type * as MarketBreadthModule from './market-breadth'
import type * as ScreenModule from './screen'

/** The network is the only fake, as in `market-breadth.test.ts`. */
vi.mock('@tickside/core/data/http/rate-limiter', async (original) => ({
  ...(await original<typeof RateLimiterModule>()),
  createRateLimiter: () => ({
    schedule: async <T>(task: () => Promise<T>, signal?: AbortSignal) => {
      signal?.throwIfAborted()
      return task()
    },
  }),
}))
vi.mock('@tickside/core/services/calendars', () => ({
  fetchTaiwanHolidays: async () => [],
  usHolidayCalendar: () => new Set<string>(),
}))

const LAST = '20261221'
let requested: string[]
/** `null`: not out yet. */
let twse: (date: string) => [code: string, close: number, turnover: number][] | null

let useScreen: typeof ScreenModule.useScreen
let useMarketBreadth: typeof MarketBreadthModule.useMarketBreadth
let marketDaysDb: typeof MarketDaysDbModule.marketDaysDb
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
  vi.useFakeTimers({
    toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
    now: new Date('2026-12-21T18:00:00+08:00'),
  })
  requested = []
  // 1101 closes above its average on the last day, 1102 below it, 1103 far above it.
  twse = (date) =>
    date === LAST
      ? [
          ['1101', 110, 5],
          ['1102', 90, 9],
          ['1103', 150, 7],
        ]
      : [
          ['1101', 100, 1],
          ['1102', 100, 1],
          ['1103', 100, 1],
        ]
  vi.stubGlobal('fetch', async (url: string) => {
    const date = new URL(url).searchParams.get('date')
    if (date === null || !url.includes('twse')) {
      return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
    }
    requested.push(date)
    const rows = twse(date)
    if (!rows) return Response.json({ stat: '很抱歉，沒有符合條件的資料!' })
    const fields = ['證券代號', '成交股數', '成交金額', '開盤價', '最高價', '最低價', '收盤價']
    const data = rows.map(([code, close, turnover]) => {
      const price = String(close)
      return [code, '1000', String(turnover), price, price, price, price]
    })
    return Response.json({ stat: 'OK', date, tables: [{ fields, data }] })
  })
  vi.resetModules()
  ;({ useScreen } = await import('./screen'))
  ;({ useMarketBreadth } = await import('./market-breadth'))
  ;({ marketDaysDb } = await import('@/platform/market-days-db'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const above: Condition = { feature: 'above-ma', slots: { days: 20 } }
const surge: Condition = { metric: 'change', op: '>', than: 0.3 }

function open(
  first: readonly Condition[],
  of: RankingMarket = 'tse',
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const conditions = ref(first)
  let screen!: ReturnType<typeof useScreen>
  const Host = defineComponent({
    setup() {
      screen = useScreen(of, conditions)
      return () => null
    },
  })
  const wrapper = mount(Host, { global: { plugins: [[VueQueryPlugin, { queryClient: client }]] } })
  return {
    screen,
    conditions,
    ids: () => screen.result.value.rows.map(({ id }) => id),
    done: () =>
      vi.waitFor(
        () => {
          expect(screen.filling.value).toEqual([])
          expect(screen.result.value.date).not.toBeNull()
        },
        { timeout: 5000 },
      ),
    leave: () => wrapper.unmount(),
  }
}

describe('useScreen', () => {
  it('asks for nothing until there is a condition', async () => {
    const page = open([])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(requested).toEqual([])
    expect(page.screen.result.value).toMatchObject({ date: null, rows: [] })
    page.leave()
  })

  it('finds those that meet every condition, the most traded first', async () => {
    const page = open([above])
    expect(page.screen.complete.value).toBe(false)
    await page.done()
    await vi.waitFor(() => expect(page.screen.complete.value).toBe(true))
    expect(page.screen.result.value).toMatchObject({
      date: '2026-12-21',
      days: 60,
      unknown: 0,
      alone: [2],
    })
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    expect(page.screen.result.value.rows[1]).toMatchObject({ close: 110, turnover: 5 })
    expect(page.screen.result.value.rows[1]!.change).toBeCloseTo(0.1, 10)
    // Another condition over the same days is worked out here, without a request.
    const before = requested.length
    page.conditions.value = [above, surge]
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1103']))
    expect(page.screen.result.value.alone).toEqual([2, 1])
    expect(requested).toHaveLength(before)
    page.leave()
  })

  it('goes back for the days a longer condition takes, and only those', async () => {
    const page = open([above])
    await page.done()
    expect(new Set(requested).size).toBe(60)
    page.conditions.value = [{ feature: 'above-ma', slots: { days: 65 } }]
    // Ten more than the average takes, for those that did not trade every day.
    await vi.waitFor(() => expect(new Set(requested).size).toBe(75), { timeout: 5000 })
    await page.done()
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1103', 'tse:1101']))
    page.leave()
  })

  it('tells of a stock that did not trade on some of the days', async () => {
    const all = twse
    twse = (date) => all(date)?.filter(([code]) => code !== '1101' || date !== '20261210') ?? null
    const page = open([{ feature: 'above-ma', slots: { days: 60 } }])
    await page.done()
    await vi.waitFor(() => expect(page.screen.complete.value).toBe(true))
    expect(page.ids()).toEqual(['tse:1103', 'tse:1101'])
    expect(page.screen.result.value.unknown).toBe(0)
    page.leave()
  })

  it('leaves no other screen with the half it had when it finishes the download', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const showBreadth = () => {
      let days!: ReturnType<typeof useMarketBreadth>['days']
      const Host = defineComponent({
        setup() {
          days = useMarketBreadth('tse', 60).days
          return () => null
        },
      })
      const plugins = [[VueQueryPlugin, { queryClient: client }]] as [
        typeof VueQueryPlugin,
        object,
      ][]
      const wrapper = mount(Host, { global: { plugins } })
      return { count: () => days.value.length, leave: () => wrapper.unmount() }
    }
    const all = twse
    twse = (date) => {
      if (requested.length > 14) throw new Error('busy')
      return all(date)
    }
    const breadth = showBreadth()
    await vi.waitFor(() => expect(breadth.count()).toBe(14), { timeout: 5000 })
    breadth.leave()
    twse = all
    const page = open([above], 'tse', client)
    await page.done()
    await vi.waitFor(() => expect(page.screen.result.value.days).toBe(60), { timeout: 5000 })
    page.leave()
    const again = showBreadth()
    await vi.waitFor(() => expect(again.count()).toBe(60))
    again.leave()
  })

  it('screens the day before while the latest is not out, and says which is missing', async () => {
    const all = twse
    twse = (date) => (date === LAST ? null : all(date))
    const page = open([above])
    await page.done()
    expect(page.screen.result.value.date).toBe('2026-12-18')
    expect(page.screen.awaiting.value).toBe('2026-12-21')
    page.leave()
  })

  it('says so when an exchange cannot be reached', async () => {
    twse = () => {
      throw new Error('offline')
    }
    const page = open([above])
    await vi.waitFor(() => expect(page.screen.failed.value).toHaveLength(1))
    expect(page.screen.failed.value[0]).toMatchObject({ venue: 'tse' })
    page.leave()
  })

  it('judges both exchanges on the same day, by the prices of that day', async () => {
    const dates: string[] = []
    for (let day = new Date('2026-12-21T00:00:00Z'); dates.length < 75;) {
      if (day.getUTCDay() % 6 !== 0) dates.unshift(day.toISOString().slice(0, 10))
      day = new Date(day.getTime() - 86_400_000)
    }
    const save = async (venue: 'tse' | 'otc', code: string, close: (date: string) => number) => {
      for (const date of venue === 'otc' ? dates.slice(0, -1) : dates) {
        const column = Float64Array.of(close(date))
        const prices = { open: column, high: column, low: column, close: column }
        const day = { venue, date, codes: [code], ...prices, volume: column, turnover: column }
        await marketDaysDb.saveDay(day, 'final')
      }
    }
    // TWSE's goes up on the 18th and is down again on the 21st, which TPEx does not have yet.
    await save('tse', '1101', (date) => ({ '2026-12-18': 110, '2026-12-21': 50 })[date] ?? 100)
    // Ex-dividend on the 18th: 96 after a reference price of 95 is a rise.
    await save('otc', '6488', (date) => (date === '2026-12-18' ? 96 : 100))
    const span = { from: dates[0]!, to: '2026-12-21' }
    const event = { code: '6488', date: '2026-12-18', before: 100, reference: 95 }
    await marketDaysDb.saveAdjustments('tse', { ...span, events: [] })
    await marketDaysDb.saveAdjustments('otc', { ...span, events: [event] })
    const page = open([{ feature: 'above-ma', slots: { days: 60 } }], 'all')
    await vi.waitFor(() => expect(page.ids()).toEqual(['tse:1101', 'otc:6488']))
    const { date, days, unknown, rows } = page.screen.result.value
    expect({ date, days, unknown }).toEqual({ date: '2026-12-18', days: 69, unknown: 0 })
    expect(rows[0]!.close).toBe(110)
    expect(rows[1]!.change).toBeCloseTo(96 / 95 - 1, 10)
    expect(page.screen.behind.value).toBe(true)
    page.leave()
  })
})
